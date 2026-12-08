---
title: "用 Traefik 收拾家里的 Homelab 网络"
description: "NAS 上的服务越装越多，端口号记不住，所以我用 Traefik 做了一个统一入口。这篇记下过程中踩的坑和最后的做法。"
date: 2026-08-09T21:10:00+08:00
categories:
  - 工具货架
tags:
  - Traefik
  - Docker
  - 群辉
  - 网络
slug: homelab-networking-with-traefik
hidden: false
---

家里的 NAS 上跑了十来个容器，有下载、刮削、智能家居、代理、订阅管理，每个都占一个端口。
刚开始只有两三个服务的时候，`192.168.1.2:8080` 这种地址还记得住，装到第八个，我就得去翻 Docker 的管理界面，才知道某个面板到底在哪个端口。

这篇文章记录我把这些服务收到一个统一入口的过程。文中的域名和 IP 都是占位的，实际部署的时候换成自己的就行。

## 先说说遇到的问题

单看每一件事都不算大问题，但是凑在一起就很烦。

首先是地址记不住，也没法分享给别人。端口本来只是实现细节，结果却成了使用者要面对的东西。换一台设备，或者换个人来用，第一句话永远是"那个下载器在几号端口来着"。

其次是全部都是 HTTP。内网服务大多默认就是明文 HTTP，浏览器每次都提示不安全，密码管理器不肯自动填充，有些前端功能（比如剪贴板和 Service Worker）干脆用不了。让每个容器各自配一套证书也不现实，十个容器就有十套续期逻辑。

然后是 80 和 443 端口已经被占了。NAS 的系统面板自带一个 nginx，一直占着这两个端口，反向代理想监听标准端口，第一步就走不通。改成 8443 之类的端口，又回到了记端口的老路。

后端也不是同一种东西。有普通的容器，有 `network_mode: host` 的容器（拿不到容器 IP），还有根本不是容器的系统套件，所以想靠一套自动发现把它们全部覆盖，是做不到的。

最后是内网域名很难拿到受信任的证书。服务没有暴露到公网，HTTP-01 验证通不过，自签证书又要在每台设备上安装根证书，家里人的手机总不能一台一台去装。

![Homelab 网络拓扑](/img/homelab-network-topology.svg)

## 给反向代理一个独立的局域网 IP

宿主机的 80 和 443 已经被占了，那就不跟它抢。我用 macvlan 给反代容器分配了一个独立的局域网 IP，在交换机看来它就是另一台设备，可以独自使用 80 和 443，跟 NAS 的系统面板互不影响。

```yaml
networks:
  lan:
    driver: macvlan
    driver_opts:
      parent: eth1
    ipam:
      config:
        - subnet: 192.168.1.0/24
          gateway: 192.168.1.1
          # 只把一小段交给 docker 分配，避开路由器 DHCP 池
          ip_range: 192.168.1.8/29
          aux_addresses:
            host-shim: 192.168.1.9
```

这里有两个细节。一个是 `ip_range` 一定要划出来，不限制的话，Docker 会认为整个 `/24` 都归它管，迟早会跟路由器的 DHCP 池冲突。另一个是用 `aux_addresses` 预留一个地址给下面要说的 shim，免得它被 Docker 分给别的容器。

## macvlan 的限制：宿主机和容器互相访问不到

macvlan 有一个不太直观的限制：容器没办法跟父接口自己的 IP 通信。也就是说，反代拿到了 `192.168.1.10`，局域网里所有设备都能访问它，只有它所在的那台宿主机 `192.168.1.2` 访问不了。

可偏偏这条路径是最需要的，因为系统面板和 host 网络的容器都跑在宿主机的 IP 上。

解决办法是在宿主机上再建一个 macvlan 接口当作 shim，专门用来跟容器那一段网络通信：

```sh
IF=macvlan-shim
PARENT=eth1
SHIM_IP=192.168.1.9
RANGE=192.168.1.8/29

ip link add "$IF" link "$PARENT" type macvlan mode bridge
ip addr add "$SHIM_IP/32" dev "$IF"
ip link set "$IF" up
ip route add "$RANGE" dev "$IF"
```

之后，所有从反代到宿主机服务的后端地址，都写 shim 的地址，不写宿主机本身的 IP。

这个接口重启之后就会消失，所以要把脚本放进开机任务里，并且写成可以重复执行的形式。我第一次就漏了这一步，重启之后所有走宿主机的服务全部返回 502，容器里的服务却一切正常。这种一半正常、一半不正常的现象，回头看就是 macvlan 隔离造成的。

## 用一张通配证书，配合 DNS 验证

内网服务没有暴露到公网，HTTP-01 验证走不通，所以改用 DNS-01。证书颁发机构会要求你在 DNS 里添加一条 TXT 记录，只要域名托管在支持 API 的服务商那里，反代就可以自动完成整个流程，域名也不需要真的解析到公网 IP。

我一次申请了一张 `*.lan.example.com` 的通配证书，之后再增加服务，就不用管证书了：

```yaml
entryPoints:
  websecure:
    address: ":443"
    http:
      tls:
        certResolver: le
        domains:
          - main: lan.example.com
            sans:
              - "*.lan.example.com"
```

这一步我踩了一个很耗时间的坑。反代在提交验证之前，会先自己查一次 DNS，确认 TXT 记录已经生效。可是家用路由器通常开着两个功能，让这个自检永远通不过：

- DNS 劫持：所有发往 53 端口的出站请求都被重定向到路由器自己，所以不管指定哪个公共 DNS 都没有用。
- DNS Rebind 保护：解析结果指向内网地址的域名，会被直接丢弃。

结果就是记录明明已经写进去了，NAS 里面却怎么都查不到，卡在自检这一步反复超时。

我的处理方式是关掉主动查询，改成固定等待一段时间：

```yaml
propagation:
  disableChecks: true
  delayBeforeChecks: 90s
```

这两行要一起配置，不能只保留前一行。通配证书里的 `lan.example.com` 和 `*.lan.example.com` 用的是同一个 TXT 记录名，两条记录的值需要同时能查到。如果等待时间设成 0，验证请求会在记录传播完成之前就发出去，同样会失败。

## 两种后端，两种配置方式

前面说过，后端并不是同一种东西，所以配置也分成两套，各管各的。

容器服务用标签自动发现。在 compose 里写几行标签，反代就会自动创建路由，新增服务的时候不用改反代自己的配置：

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.docker.network=proxy"
  - "traefik.http.routers.app.rule=Host(`app.lan.example.com`)"
  - "traefik.http.routers.app.entrypoints=websecure"
  - "traefik.http.services.app.loadbalancer.server.port=3000"
```

其中 `exposedByDefault: false` 很重要，没有写标签的容器就不会被暴露，这样即使哪天随手启动了一个容器，也不会被挂上域名。`traefik.docker.network` 同样不能省，因为容器往往同时连着好几个网络，不指定的话，反代可能会拿到一个它根本访问不到的 IP。

非容器服务用文件声明。系统套件和 host 网络的容器拿不到容器 IP，只能手动写后端地址，指向前面建的 shim：

```yaml
http:
  routers:
    hass:
      rule: "Host(`hass.lan.example.com`)"
      service: hass
      entryPoints: [websecure]
  services:
    hass:
      loadBalancer:
        servers:
          - url: "http://192.168.1.9:8123"
```

两种方式共用同一套域名和同一张证书，区别只在最后一步转发到哪里。

![请求分流](/img/homelab-request-routing.svg)

## 反代和应用之间单独用一个网络

反代跟应用之间，我单独建了一个 Docker 网络（叫 `proxy`），并且设成 `internal`。它只负责反代到应用这一段流量，没有网关，所以不会抢走容器的默认路由。容器访问公网，仍然走各自项目原本的默认 bridge。

这样做看起来有点强迫症，但好处是排查问题的时候思路很清楚：如果某个容器连不上外网，可以马上排除入站网络的原因。

## 其他几个踩过才知道的地方

不要给反代容器自己加 `traefik.enable=true`。它跑在 macvlan 上，没有声明 `ports`，自动发现就会尝试给它创建一个默认的 service，然后报 `port is missing`。更糟的是，这个错误会让整个容器的配置失效，连带你配好的管理面板路由一起不能用。管理面板应该使用内部服务 `api@internal`，并且在文件配置里声明。

这个坑让人头疼的地方在于，报错和现象对不上。你看到的是面板返回 404，日志里却是一行关于端口的报错。

另外，直连端口最好留着。反代挂了、证书过期了、配置写错了，总得有办法能进去修。关键的服务我都保留了一个 `ports:` 映射，平时不用，出问题的时候就很有用。

日志也建议写一份到磁盘。排查的时候，我不想每次为了看日志都去折腾容器权限，直接读文件会方便很多。

还有一点，要先分清楚是自己连不上，还是服务真的挂了。人不在家，或者没有连 VPN 的时候，各种超时的报错很容易被当成服务出了问题。先确认自己在不在这张网络里，可以少走很多弯路。

## 现在的样子

现在所有服务都使用同一个域名后缀，全部走 HTTPS，证书也是受信任的，浏览器不再报警，密码管理器可以正常填充，家里人只需要记住一个首页地址。

新增一个服务，现在只需要三步：

1. 写 compose，加上五行标签；
2. 执行 `docker compose up -d`；
3. 打开 `https://newapp.lan.example.com`。

不用处理证书，不用分配端口，也不用改反代的配置。前面这些坑加起来花了我大半天，不过之后每次新增服务只要几分钟，我觉得折腾基础设施能说得过去的理由，也就是这个了。

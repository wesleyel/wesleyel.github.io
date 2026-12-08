---
title: Flowie
description: 键盘优先的大纲笔记，本地优先，原生 Rust 驱动
tagline: 把想法写成大纲，再让它们互相连接。
category: Tools
status: active
weight: 0
featured: true
mock: flowie
icon: /img/work/flowie-icon.png
link: https://flowie.org/zh-cn/
license: GPL-3.0-or-later
platforms: [macOS, iOS, Windows, Linux, Web]
stack: [Rust, GPUI, SQLite, MCP]
features:
  - title: 全键盘
    text: 每个操作都能自定义快捷键，鼠标侧键也行。⌘K 跳转到任意条目，⌘⇧K 打开命令面板。
  - title: 本地优先
    text: 笔记存在你设备上的 SQLite 里。没有账号，没有托管云，没有统计追踪。
  - title: 原生速度
    text: Rust 与 GPUI 渲染，数十万条目的大纲依然流畅。
  - title: 连接想法
    text: 用 [[ 建立双向链接，用镜像让同一条想法出现在多个位置，再加上每天一页的日记。
also:
  - title: 公式
    text: 行内 $…$ 与独立 $$…$$ 的 LaTeX 公式原位实时渲染。
  - title: 条件搜索
    text: 按标签、人名、待办、日期筛选，还能内嵌动态查询。
  - title: 自建同步
    text: 一个 Docker 容器就能跑起 flowie-server。
  - title: 导入导出
    text: OPML、Markdown 与纯文本，兼容 Workflowy 导出。
  - title: MCP
    text: 让 AI 助手读取或以可撤销的方式修改你的大纲。
  - title: 三套主题
    text: 浅色、深色与护眼，强调色可换。
links:
  - name: 官网
    url: https://flowie.org/zh-cn/
  - name: 网页版
    url: https://flowie.org/app/
  - name: App Store
    url: https://apps.apple.com/cn/app/id6835913837
  - name: GitHub
    url: https://github.com/wesleyel/flowie
---

Flowie 是我自己写的大纲笔记。它把嵌套大纲、双向链接、实时公式、条件搜索和 AI 助手接入放进同一个 GPU 加速的工作区，所有内容都保存在你自己设备的本地 SQLite 数据库里。没有账号，没有托管云，没有统计追踪。

## 它擅长什么

- **全键盘。** 每个操作都有可自定义的快捷键，鼠标侧键也能绑定。`⌘K` 跳转到任意条目，`⌘⇧K` 打开命令面板。
- **原生速度。** 基于 Rust 与 GPUI 构建，数十万级条目的大纲依然流畅。
- **连接想法。** 每个条目都是一个页面。用 `[[` 建立双向链接，用镜像让同一条想法同时出现在多个位置，另有每天一页的日记。
- **原生公式。** 行内 `$…$` 与独立 `$$…$$` 的 LaTeX 公式在原位实时渲染，光标靠近时才展开源码。
- **自建同步。** 需要多设备时，一个 Docker 容器就能跑起 `flowie-server`；也可以随时导入导出 OPML 与 Markdown。
- **和 AI 协作。** 内置 MCP 服务器，让 AI 助手读取你的大纲，或以可撤销的方式实时修改它。

## 在哪里用

macOS、iOS 与 iPad 在 App Store 一次买断，三端通用；macOS 也可以通过 Homebrew 安装开源版，Windows 与 Linux 有预览版，浏览器里也能直接试用网页版。

---
title: "301 张打不开的魔兽地图"
description: "研究魔兽地图的 MPQ 保护手法，看看那些读不出来的地图到底是怎么回事，以及我最后想到的三种办法。"
date: 2026-08-14T18:59:57+08:00
categories:
  - 工具货架
tags:
  - Warcraft III
  - MPQ
  - 逆向
slug: mpq-map-protection
hidden: false
---

[上一篇](/p/war3-map-archive/)整理完一万张地图之后，还剩 301 张读不出元数据，名字、作者、推荐人数全是空的，在站点上只能显示文件名。

这 301 张里面，有 223 张可以通过扫描扇区数据，勉强提取出一部分信息，另外 78 张连这样都不行。我想弄清楚，它们到底被做了什么。

## 一、地图保护都做了什么

`w3x` 其实就是一个 MPQ 归档，前面加了 512 字节的 `HM3W` 头。MPQ 靠两张表来定位文件：hash 表根据文件名的哈希值来索引，block 表里存的是文件实际的偏移、大小和标志位。这两张表都是用固定的密钥加密的，而密钥表本身是由一个确定的算法生成的：

```python
CRYPT = [0] * 0x500

def _prepare():
    seed = 0x00100001
    for i in range(0x100):
        idx = i
        for _ in range(5):
            seed = (seed * 125 + 3) % 0x2AAAAB
            hi = (seed & 0xFFFF) << 16
            seed = (seed * 125 + 3) % 0x2AAAAB
            CRYPT[idx] = hi | (seed & 0xFFFF)
            idx += 0x100

def hash_string(name, kind):
    """kind: 0x000 桶索引， 0x100 名字 A, 0x200 名字 B, 0x300 文件密钥"""
    seed1, seed2 = 0x7FED7FED, 0xEEEEEEEE
    for b in name.encode("latin-1", "replace"):
        ch = _UP[b]
        seed1 = CRYPT[kind + ch] ^ ((seed1 + seed2) & 0xFFFFFFFF)
        seed2 = (ch + seed1 + seed2 + (seed2 << 5) + 3) & 0xFFFFFFFF
    return seed1 & 0xFFFFFFFF
```

当年流传的那些保护手法，基本上都建立在两个说法上：一是即使拿到了 MPQ，也不知道里面有哪些文件，二是只有知道文件名，才能访问到文件。顺着这两个说法，就有了几种常见的做法：把 `dwBlockTableSize` 改得比 `dwHashTableSize` 还大，把已经失效的 hash 项和 block 项改成有效，或者把 `dwHashTableSize` 放大，让暴力枚举 listfile 变得特别慢。这些做法确实能让当年的 MPQ 工具失效，不过能影响的范围很有限。

第一个说法放在 `w3x` 上基本没有意义。地图里的文件名是一个固定的集合（`war3map.w3i`、`war3map.j`、`war3mapMap.blp` 等等），导入文件的路径也直接写在 `war3map.imp` 里。只要读取方了解这个格式，就根本不需要去枚举。

第二个说法本身就是错的。block table 里已经有 offset、size 和 flags，不需要文件名也可以导出每个成员的原始字节。加密成员的密钥，也可以用已知的明文反推出来（StormLib 的 `DetectFileKeyByContent` 就是这么做的）。甚至连表都可以不用，因为 MPQ 的扇区是由一个字节的压缩掩码和压缩数据流组成的，zlib 压缩的成员在文件里就是以 `02 78 9C` 开头，直接在文件里搜索就能找到。

所以这些手法真正影响的是枚举文件的工具，对按名字读取文件的游戏没有影响。魔兽只会读取它需要的那几个文件，从来不会去枚举，这也是加密过的地图依然可以正常游戏的原因。

另外有两个细节，我觉得在实现读取的时候应该照着做：

- `dwHeaderSize` 只需要跟 `0x20` 比较大小。Storm 接受任何大于等于 `0x20` 的头，只有那些要求必须等于 `0x20` 的工具，才会被这种手法骗到。
- 计算桶的掩码时，必须使用头里声明的表大小。`HashString(name, 0) & (dwHashTableSize - 1)` 是 Storm 的算法，如果把超出文件范围的表截断成更小的 2 的幂，尾部的条目就会丢失。

接下来看数据。我把这 301 张地图逐个检查了一遍，看看这些手法到底有没有出现：

| 招式 | 出现次数 |
|---|---|
| `dwBlockTableSize > dwHashTableSize` | 10 |
| 声明的 block 数超出文件尾 | 9 |
| 声明的 hash 数超出文件尾 | 2 |
| `dwHeaderSize` 被改坏 | 72 |
| 额外的假 `MPQ\x1A` 头 | 1 |

301 张里面，只有 10 张用了最常见的那一招，这些手法解释不了这批地图，所以得换个方向去找原因。

## 二、先排除一个猜测：不是换了密钥

在 295 张文件头还可以使用的地图里，有 284 张在声明的位置上，用标准密钥解密 hash 表得到的都是乱码，其中 276 张连一个已知的魔兽文件名都对不上。

最容易想到的猜测就是保护者换了加密密钥。不过这个猜测是可以排除的，因为在 Storm 的表加密算法里，第 0 个字的掩码只跟密钥有关：

```
seed0 = 0xEEEEEEEE + CryptTable[0x400 + (key & 0xFF)]
mask0 = key + seed0
```

只要能猜出明文的第 0 个字，`mask0` 就确定了。而密钥的低字节只有 256 种可能，每一种都能唯一确定一个候选密钥。这样需要验证的只有 256 个候选，不用试遍 $2^{32}$ 个：

```python
def candidate_keys(raw0, plain0):
    """由 raw0 ^ plain0 反推所有自洽的密钥"""
    mask0 = raw0 ^ plain0
    out = []
    for b in range(256):
        seed0 = (0xEEEEEEEE + CRYPT[0x400 + b]) & 0xFFFFFFFF
        key = (mask0 - seed0) & 0xFFFFFFFF
        if key & 0xFF == b:          # 自洽性检查
            out.append(key)
    return out
```

明文第 0 个字很容易猜：hash 表的空槽是 `0xFFFFFFFF`，block 表第 0 项的偏移通常是 `0x20`。

在正常的地图上，这段代码一次就还原出了标准密钥 `0xC3AF3770`，并且解出了 20 多个文件名，说明这个方法本身没有问题：

```
key 0xC3AF3770 (empty slot) score 1.00
names=['war3mapSkin.txt', 'war3map.shd', 'war3map.w3i', 'war3map.w3h', ...]
标准密钥就是 0xC3AF3770
```

但是在那 284 张地图上，没有任何一个密钥能解释声明位置上的那块数据。我又写了一个全文件扫描，在每个字节偏移上都尝试用标准密钥解密 block 表（第 0 个字的掩码是固定的，所以可以先做一次很便宜的预筛选）。健康的地图可以在声明的位置上准确命中，而这些地图上一个都没有找到。

所以表并不是换了密钥，也不是被挪到了别的位置，而是表已经不存在了。

## 三、不依赖表也能读：沿着数据区往下走

成员的数据还在，而且数据自己带有描述信息。

MPQ 会把成员从归档的开头开始连续存放，每个基于扇区存储的成员，都以它自己的扇区偏移表开头。这个表由 `n+1` 个小端序的 `u32` 组成，第一个值正好是 `4*(n+1)`，最后一个值就是这个成员压缩后的大小。有了这些信息就够了，不需要读任何一张表，就能从 `0x20` 一路走到 hash 表开始的位置：

```rust
fn member_at(&self, buf: &[u8], pos: u64, end: u64) -> Option<SalvagedMember> {
    let start = self.offset.checked_add(pos)?;
    let first = LittleEndian::read_u32(&buf[start as usize..]);
    if first < 8 || first % 4 != 0 || first > MAX_SECTOR_TABLE {
        return None;
    }
    let count = first / 4;                        // 扇区数 + 1
    let mut offsets: Vec<u32> = Vec::with_capacity(count as usize);
    for i in 0..count {
        offsets.push(LittleEndian::read_u32(&buf[(start + u64::from(i) * 4) as usize..]));
    }
    // 扇区表单调递增，且没有哪个扇区能超过归档声明的扇区大小；噪声两条都过不了
    for pair in offsets.windows(2) {
        if pair[1] < pair[0] || pair[1] - pair[0] > self.sector_size {
            return None;
        }
    }
    let packed_size = *offsets.last()?;
    Some(SalvagedMember { offset: pos as u32, packed_size, sector_offsets: offsets })
}
```

我拿 200 张健康的地图来验证，这种走法有 99 张可以准确还原出真实的 block 表（偏移、大小和顺序完全一致），其余的大部分也能还原出正确的前半部分。遇到长度为零的成员、单块存储的成员和加密的成员，它就会停下来，因为加密成员的扇区表本身也是加密的，没办法读取。

在那 301 张地图上，它找到了 192 张的 `war3map.w3i`、172 张的 `war3mapMap.blp` 和 113 张的 `war3map.wts`。封面和字符串表是这次新增的收获，之前的扇区扫描只能找到 w3i 和 wts。

有一点需要说明，这个方法拿不到文件名。文件名只存在 hash 表里，而且是单向哈希，没有办法反推出来。所以走出来的成员，只能根据内容来判断它是什么类型的文件。

## 四、尾部每隔 9 个字节出现一个 0x00

有一张 66 KB 的地图，结构完整得让人觉得可疑：成员从 `0x20` 开始连续排列，一直到 `0x10324`，这正好是文件头声明的 hash 表位置。从这里到文件末尾刚好是 496 字节，也就是 16×16 + 15×16，正好等于声明的 16 个 hash 项加 15 个 block 项。所有的数字都对得上，只有内容是乱码。

我把这一段导出来之后，规律用眼睛就能看出来：

```
00010324  5b cd 86 2d 07 c6 00 61  08 c3 73 b8 7c 41 12 00  [..-...a..s.|A..
00010334  6d b2 ab 4d f6 b4 c9 be  00 36 39 d0 26 87 da e4  m..M.....69.&...
00010344  a3 00 36 f9 a4 4d 8e f4  4f 1e 00 d1 a4 db 5d 3a  ..6..M..O.....]:
```

每隔 9 个字节就有一个 `0x00`。我统计了一下，从 `0x101F8` 到文件末尾一共有 55 个零字节，间隔全部都是 9。

把这些零字节去掉之后，hash 表就完整地显示出来了，16 个槽位里有 15 个真实的文件名，block 索引从 0 到 14 一个不缺：

```
 0 war3map.w3i     blk=7      8 Scripts\war3map.j  blk=e
 1 war3map.w3t     blk=a      9 war3map.w3a        blk=4
 2 war3mapMisc.txt blk=3     10 war3map.doo        blk=c
 3 war3map.mmp     blk=b     11 war3map.shd        blk=6
 5 war3map.wts     blk=8     13 war3map.w3e        blk=0
 6 war3map.wpm     blk=9     14 war3mapMap.blp     blk=1
 7 war3mapSkin.txt blk=5     15 war3map.w3u        blk=2
```

block 表只保留下来 7 项，因为中间插入的字节把后面的部分挤到了文件外面。不过这 7 项跟前面走出来的成员完全对得上，偏移分别是 `0x20`、`0x2E8F`、`0x6C8B`、`0x7F9C`、`0x8091`、`0x89B5` 和 `0x8AA2`，一个都不差。block 索引的顺序就是数据的顺序，所以丢掉的那一部分，也可以通过前面的走法补回来。

这个发现也说明了一件事：文件头、成员链和文件长度三者互相吻合，说明这是后来才损坏的，并不是有意的保护手段。Storm 自己也读不了这样的文件。所以这条线索最后没有写进代码，因为前面的走法不需要文件名，就能得到同样的成员。

## 五、真正拖住整个流程的 bug

做完上面这些之后，我把打捞的逻辑接到批量重新扫描里，结果 10365 个对象跑到 99% 就卡住了，再也没有动过。

我先后猜了好几个原因：是走表的时候没有设上限吗？是完整解压的开销太大吗？是内存被占满了吗？还是并发数太高了？每一次我都改了一些东西，但每一次都没有解决问题。

最后我老老实实地用采样的方式来查。第一次采样出来的全是裸地址，因为 release profile 里开了 `strip = true`，符号都被去掉了。我把这个配置改成保留符号再重新运行，调用栈就很清楚了：

```
catalog::derive → salvage_w3i (catalog.rs:747)
  → war3_mpq::compression::decompress (compression.rs:46)
    → implode::exploder::Exploder::explode_block
```

出问题的代码是这样的：

```rust
let mut exploder = Exploder::new(&DEFAULT_CODE_TABLE);
let mut cpos: u32 = 1;
let mut c = 0;
while !exploder.ended {
    let abuf = &mut data[cpos as usize..len];
    let x = exploder.explode_block(abuf).unwrap();
    cpos += x.0 as u32;                       // x.0 == 0 时，永远不前进
    for (d, s) in out.iter_mut().zip(x.1.iter()) {
        *d = *s;                              // 每个 block 都从 out[0] 覆写
        c += 1;
    }
}
```

这里其实有两个 bug 叠在一起。

第一个是死循环。如果某个 block 既没有消耗输入，也没有产生输出，`cpos` 就不会前进，`ended` 也不会被置位，循环就永远不会结束。打捞数据的时候，本来就要把一堆无用的字节交给解压器，碰上这种情况是迟早的事。

第二个是多个 block 的写入位置错了。每个 block 都是从 `out[0]` 开始写入的，而 `c` 却在不断累加。所以任何超过一个 block 的 implode 文件，解出来的结果都是错的。

修改的办法也很简单，就是让循环必须有进展，并且把数据写到正确的位置：

```rust
while !exploder.ended && read < data.len() && written < out.len() {
    let (consumed, block) = exploder
        .explode_block(&data[read..])
        .map_err(|_| Error::new(ErrorKind::InvalidData, "PKWARE stream is malformed"))?;

    if consumed == 0 && block.is_empty() {
        return Err(Error::new(
            ErrorKind::InvalidData,
            "PKWARE stream stopped making progress",
        ));
    }

    read += consumed;
    let take = block.len().min(out.len() - written);
    out[written..written + take].copy_from_slice(&block[..take]);
    written += take;
}
Ok(written)
```

改完之后，593 个待处理的对象全部跑完，一共只用了 1.85 秒。

这件事里还有一个教训。排查的时候，我一度认为是"逐字节寻找 zlib 头"的暴力扫描开销太大，于是把它从默认的流程里拿掉了，结果有 29 张地图又变成了读不出来。等 implode 的问题修好，我重新测了一下，这个扫描从头到尾用了不到 2 秒。它从来都不是瓶颈，只是它离真正出问题的地方最近，看起来最可疑。

## 六、结果

最终目录里的状态如下：

| | 现在 | 之前 |
|---|---|---|
| ok | 9775 | 9772 |
| carved（扇区打捞） | 223 | 226 |
| metadata_error | 78 | 78 |
| 战役包（不解析元数据） | 289 | 289 |

有 3 张地图从"只能提取出一部分信息"变成了"完全可以读取"，靠的是两个跟保护没有关系的修复。一个是扇区位移超过 31 的时候，要按照 x86 寄存器的行为回绕（有三张地图的 `sector_size_shift` 是 65295，Storm 在寄存器里移位时只取低 5 位，所以它们本来就是正常的地图，是我自己的实现把它们拒绝了）。另一个就是上面说的 implode 问题。

那 78 张仍然读不出来的地图，绝大多数都卡在同一个地方：第一个成员是加密的，它的扇区表也一起被加密了，所以走法在第一步就停住了。而 `FILE_ENCRYPTED` 的密钥是由文件的 basename 派生出来的，文件名恰好又是唯一拿不到的东西。

不过第二节用到的已知明文方法，在这里同样可以使用。扇区表的第 0 项一定是 `4*(n+1)`，只要枚举合理的扇区数，就可以把候选密钥缩小到一个很小的范围，然后逐个用"偏移单调递增、扇区能够解压"来验证。StormLib 的 `DetectFileKeyByContent` 也是这样做的。这是我接下来要做的事情，现在还没有写。

代码都在 [war3-maps](https://github.com/war3-archive/war3-maps)：MPQ 的读取在 `crates/war3-mpq`，打捞的逻辑在 `salvage.rs` 和 `carve.rs`，详细的验证记录在 [docs/PROTECTED_MAPS.md](https://github.com/war3-archive/war3-maps/blob/main/docs/PROTECTED_MAPS.md)。

回头来看，当年那套保护思路想防住的是别人知道文件名，但实际上真正的关键在于数据还在不在。文件名没了，可以沿着结构往下走，结构没了，还可以按特征去扫描，只要字节还在，总有办法。最后让我卡了三个小时的，反而是我自己代码里的一个只有二十行的循环。

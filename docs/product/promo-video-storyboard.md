# lumen 宣传视频分镜脚本 (Promo Video Storyboard)

- **概念版本**：v1.0 (2026-11)
- **片名**：《现实的通道》 / *The Inhabited Web*
- **预估时长**：65 秒 (1分05秒)
- **可视化原型**：[`promos/promo-storyboard.html`](../../promos/promo-storyboard.html)（含各镜头 SVG 手绘构图、原声音频在线播放与联动交互）
- **原声音频资产（Electro-Acoustic Hybrid · Twin 3 + Real Samples + Valhalla VST3）**：
  - 母带级无损：[`promos/lumen-soundtrack.wav`](../../promos/lumen-soundtrack.wav) (44.1kHz / 16-bit Stereo, Peak -0.80 dBFS, Integrated RMS -14.54 dBFS)
  - 高码率发布版：[`promos/lumen-soundtrack.mp3`](../../promos/lumen-soundtrack.mp3) (320kbps CBR)
  - 多轨 MIDI 工程：[`promos/lumen-soundtrack.mid`](../../promos/lumen-soundtrack.mid) (7 轨电子合成与原声乐器分轨工程)
  - 编曲与 VST3 混音管线：[`scripts/compose-soundtrack.py`](../../scripts/compose-soundtrack.py) (调用本机 `FabFilter Twin 3.vst3` 渲染 24-bit 模拟滤波琶音序列、Moog 风低音、6 复音宽声场合成铺底与晶莹电子钟琴，叠加 IDM 微节拍脉冲鼓组以及毛毡钢琴、Tine Rhodes 电钢琴、独奏大提琴实录采样，串联 `ValhallaDelay.vst3` 磁带乒乓延迟、`ValhallaSupermassive.vst3`、`ValhallaShimmer.vst3`、`ValhallaVintageVerb.vst3` 与 `FabFilter Pro-L 2.vst3` 母带限制)

---

## 1. 核心叙事与设计基调

> **“现实始终是敞露的，但人的观察只能基于透镜。lumen 存在不是为了制造浮夸的插件，而是让一张网页感觉像有人住过。”**

### 视觉色彩准则 (依据 `docs/product/ui-design-language.md`)
- **主色调 (Hue 194)**：全片 90% 画面使用 194°（深海青 / 青墨色），明度在 13%~95% 之间分层，沉静、深邃且克制。
- **暖色点缀 (Amber Filament)**：仅在 Companion 同在模式与人情连接时出现琥珀金光 (`#f59e0b`)，如同寒夜中点亮的一根钨丝。
- **原网页尊重**：原网页是主体文物（Artifact），Marker 绝不破坏排版，采用克制的几何 Bracket 与微透毛玻璃手卡。

---

## 2. 镜头清单与分镜详情

| 镜头号 | 时间段 | 景别 / 运镜 | 核心画面与动作 (Visual & Action) | 旁白台词 (Voiceover) | 音效与配乐 (SFX & Music) |
|---|---|---|---|---|---|
| **Shot 01**<br>孤寂之境 | 00:00 - 00:12<br>(12s) | 特写 / 缓慢推镜 | 暗夜书房，冷光打在读者脸上。屏幕是一篇深邃的冷色调技术随笔，鼠标轻滚，只有光标在空旷中闪烁。 | “互联网每天诞生数以亿计的网页。<br>它们就像一座座巨大的空旷展厅——冰冷、寂静，而你总是独自一人。” | 空灵低音钢琴单音 (Eb) + 极微弱的空间空气白噪音 + 鼠标微机械滚轮音。 |
| **Shot 02**<br>微光初现 | 00:12 - 00:26<br>(14s) | 中近景 / 聚焦交互 | 光标划选段落，端庄克制的几何 Bracket 浮现。伴随轻盈的“几何绽放”，右侧展开一张青墨色 Lens 卡片，用户写下思考并签名 `@alex.lens`。 | “直到你在文字间，落下属于你的透镜。<br>不是浮动的弹幕，不是打扰的侧边栏。它像一张轻巧的手卡，安静地扎根在段落身旁。” | 细腻的羊皮纸摩擦声 (Paper brush) + 柔和的空气共振音 (Soft chime) + 钢琴流动琶音切入。 |
| **Shot 03**<br>岁月的层叠 | 00:26 - 00:42<br>(16s) | 移镜 / 多视角多图层 | 镜头流转于论文、经典文学与附带架构图的 PDF（展示 Region Lens 框选）。演示阅读模式从 Quiet（专注隐藏）平滑切换至 Full（完整呈现共读卡片网）。 | “时间在这里沉淀。<br>有人补充了上下文，有人指出图表中的微妙细节，有人留下了指向另一片知识的线索。<br>这页纸不再是一次性的阅读物，它成了一处拥有共同记忆的场所。” | 大提琴温润加入，低音与中音交织，伴随类似翻阅旧书与微小晶体开关的温润音效。 |
| **Shot 04**<br>此刻的微光 | 00:42 - 00:54<br>(12s) | 情绪镜头 / 特写 | 页面右下角琥珀暖光微亮（Amber Filament），提示“2 reading”。读者点开 Companion 模式，短对话与轻巧的 Emoji 微光跃过段落，随即重归宁静。 | “偶尔，你还会遇到同样在这页停留的旅人。<br>点亮 Companion，感受一份无需言语的安静同在。<br>一次轻巧的 Emoji 示意，一句心照不宣的轻语，随即各赴前程。” | 温暖的木吉他单音拨弦 + 低音提琴 + 琥珀灯丝通电时的微温弱电流质感声 (Warm hum)。 |
| **Shot 05**<br>万卷通明 | 00:54 - 01:05<br>(11s) | 升维全景 / 品牌收束 | 镜头急速向星空深处拉远，数千个网页在黑夜中亮起，青墨色与琥珀色光点如星轨般彼此连结。最终收束至 lumen 几何棱镜 Logo 与标语。 | “现实始终敞露，只待你以透镜凝视。<br>让每一次阅读，都化为后来者的路标。<br><b>lumen</b> · 让网页成为有人住过的地方。” | 弦乐与钢琴交响升华至高潮后轻柔收束，余留一声清澈晶莹的音叉泛音 (Pure sine chime)。 |

---

## 3. 落地建议与 Roadmap 追踪

该宣传片可以作为一次高质量的产品视觉发布素材。建议：
1. **录制实拍 / 屏幕素材**：可使用 `promos/lumen-card-theater.html` 和真实的 Chrome 扩展操作录屏（挑选 Paul Graham 文章、React 文档和经典 PDF）。
2. **Roadmap 记录**：当确定进入制作阶段后，建议将其注册为 Roadmap 上的独立 Feature（如 `feature:promo-video-v1`），追踪素材收集、录屏制作、配音混音与成片验收。

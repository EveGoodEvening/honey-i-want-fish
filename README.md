# 老公，我想吃鱼了

> 老婆：「老公，我想吃鱼了。」
> 老公：「楼下超市有。」
> 老婆：「我说的是『鱼』，不是『冻过的鱼』。」

第一人称写实水下打鱼 + 做饭游戏，用浏览器就能玩。老婆每天点一道菜，老公跳下渔船，
带着鱼枪去把它找回来。菜一天比一天离谱：真鲷、石斑、龙虾、鱿鱼、蓝鳍金枪鱼……最后一天，
她在新闻里看到一条「很大的鱼」。

在线地址：https://evegoodevening.github.io/honey-i-want-fish/ （推送到 `main` 后自动部署）

## 截图

均为游戏实机画面，点击可看大图。

| | |
| --- | --- |
| ![标题画面](docs/screenshots/title.jpg) | ![珊瑚礁](docs/screenshots/reef.jpg) |
| ![大白鲨](docs/screenshots/great-white.jpg) | ![巨齿鲨](docs/screenshots/megalodon.jpg) |
| ![沉船](docs/screenshots/wreck.jpg) | ![红烧石斑](docs/screenshots/dinner.jpg) |

## 怎么玩

六天，六道菜，每天一片不同的海：清晨的珊瑚礁、正午的礁盘边缘、黄昏的沉船和海藻林、
夜潜、断崖外的大蓝水、暴风雨里的海沟。通关后开放「自由潜水」。

- **靠近**：鱼怕人。慢慢游，别猛蹬，挑好角度再开枪。打中头部，鱼最鲜，老婆给的钱也最多。
- **搏鱼**：大鱼中枪会跑。它冲的时候松手放线，累了再按住左键收线，张力拉满线就断。
- **空气**：越深用得越快。回到船边可以换气瓶，远的地方挂着备用气瓶。
- **鲨鱼**：血会把它们引来，它们也会抢你的鱼。撞上来之前按 Q，可以用刀把它顶开。
- **做饭**：腌、火候、装盘，三个按时机的小操作。鱼的新鲜度和手艺一起决定评价。
- **渔具店**：气瓶、鱼枪、脚蹼、鱼护、潜水服、手电，各升三级。

| 操作 | 按键 |
|---|---|
| 游动（跟着视线方向） | W A S D / 方向键 |
| 上浮 / 下潜 | 空格 / C |
| 猛蹬（鲨鱼快撞上时配 A / D 侧闪） | Shift |
| 瞄准 / 射击、按住收线 | 鼠标右键 / 左键 |
| 装填 | R |
| 抓取、上船、换气瓶 | E |
| 挥刀、顶开鲨鱼 | Q |
| 手电 | F |
| 看点菜单 / 暂停 | Tab / Esc |

## 运行

需要 Node.js 24.22.1 或更新的 24.x，以及支持 WebGL2 的桌面浏览器，建议独立显卡。

```bash
npm ci
npm run dev        # http://127.0.0.1:5173
npm run build      # 产物在 dist/，约 56 MB，主要是模型和贴图
npm run preview
```

第一次打开会按显卡自动选画质，可在「设置」里改；`?quality=low|medium|high` 可临时指定。

## 项目结构

```
src/core/    主循环、状态、输入、存档、素材加载
src/gfx/     水体光照（吸收、焦散、散射）、海面、体积光、天气、粒子、后期
src/world/   海底地形、珊瑚礁、海藻林、沉船、渔船
src/life/    鱼群、鲨鱼、海龟和蝠鲼等，以及顶点着色器里的游动
src/player/  潜水员、鱼枪、手
src/game/    菜单与数值（data.js）、厨房、过场镜头、渔具展示
src/ui/      界面与 HUD
src/audio/   全部实时合成的声音和配乐
scripts/     素材流水线、模拟器、截图与流程测试
```

接口约定见 [docs/DESIGN.md](docs/DESIGN.md)，开发命令和踩过的坑见 [AGENTS.md](AGENTS.md)。

## 素材与许可

模型、贴图和天空来自扫描或公开作品，许可为 CC0、CC BY 4.0 或 CC BY-NC 4.0，作者和出处见
[public/CREDITS.txt](public/CREDITS.txt)，游戏里「致谢」也能看到。声音全部由代码合成。

**DigitalLife3D 的 3 个模型只能用于非商业用途**（CC BY-NC 4.0）：`public/assets/shark/` 里的
`turtle`、`manta`、`rightwhale`。五种鲨鱼、大部分珊瑚、沉船、鱼枪和厨房是本项目用 Blender 脚本自己做的（`scripts/blender/`）。
本游戏是免费、无广告的网页版。
如果要收费、加广告或用于其他商业用途，先换掉它们，或向 [DigitalLife3D](https://www.digitallife3d.org) 取得授权。

游戏使用 three.js 和 meshoptimizer 的解码器，许可全文见
[public/THIRD_PARTY_NOTICES.txt](public/THIRD_PARTY_NOTICES.txt)，会随网站一起发布。
这些声明只适用于第三方内容，不表示本项目自身的代码采用同样的许可。
字体使用玩家设备上已有的字体，项目不分发字体文件。

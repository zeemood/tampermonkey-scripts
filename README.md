# 篡改猴自用脚本

这里是 zeemood 的个人 Tampermonkey 用户脚本集合，按自己的使用习惯编写和维护。

这些脚本主要用于解决日常浏览和刷题中的一些小问题，不代表任何相关平台，也不承诺通用性、持续更新或技术支持。请自行评估使用风险，遵守法律法规及平台规则；因使用脚本产生的账号、数据或其他损失由使用者自行承担。

## 脚本列表

| 目录 | 脚本 | 主要功能 | 说明 |
| --- | --- | --- | --- |
| `fenbi/` | **FoxBili 助手** | 粉笔行测题目复制、划词查词、生词本、WebDAV 同步、隐藏解析视频、使用须知、检查更新 | [查看详情](fenbi/README.md) |
| `bilibili/` | **Bilibili 音量突破 100%** | 音量增强最高至 300%，左下角提供控制条 | [查看脚本](bilibili/volume.tune.user.js) |
| `chaogejiaoyu/` | **超格教育字幕调整按钮** | 调整字幕大小、底部居中半透明底色、倍速下拉控制，兼容双窗口 | [查看脚本](chaogejiaoyu/SubtitlesCtrlBar.user.js) |

## 安装

1. 在浏览器中安装支持用户脚本的扩展，例如 [Tampermonkey](https://www.tampermonkey.net/)。
2. 点击下方链接安装或更新对应脚本：

- [FoxBili 助手](https://v4.gh-proxy.org/https://raw.githubusercontent.com/zeemood/tampermonkey-scripts/master/fenbi/fenbi.foxbili-assistant.user.js)
- [Bilibili 音量突破 100%](https://v4.gh-proxy.org/https://raw.githubusercontent.com/zeemood/tampermonkey-scripts/master/bilibili/volume.tune.user.js)
- [超格教育字幕调整按钮](https://v4.gh-proxy.org/https://raw.githubusercontent.com/zeemood/tampermonkey-scripts/master/chaogejiaoyu/SubtitlesCtrlBar.user.js)

3. 首次使用 FoxBili 助手前，请阅读脚本内的“使用须知”并确认；其他脚本请按各自的使用场景启用。

## 目录结构

```text
.
├── bilibili/
│   └── volume.tune.user.js
├── chaogejiaoyu/
│   └── SubtitlesCtrlBar.user.js
├── fenbi/
│   ├── README.md
│   ├── fenbi.foxbili-assistant.user.js
│   ├── modules/
│   ├── styles/
│   ├── vendor/
│   └── assets/
├── LICENSE
└── README.md
```

## 开源协议

除另有说明的第三方组件外，本仓库代码采用 [GNU Affero General Public License v3.0 only](LICENSE)（`AGPL-3.0-only`）授权。

- 本仓库的代码按“现状”提供，不附带任何明示或暗示的担保；使用风险由使用者自行承担。
- 分发本仓库代码或修改版时，须保留版权与许可声明、标明修改，并附上完整的对应源码。
- 通过网络向用户提供修改版的功能时，也须以同等方式提供完整的对应源码。

FoxBili 助手使用的第三方组件（如 SnapDOM）遵循各自许可证；相关声明、功能说明与鸣谢见 [FoxBili 助手 README](fenbi/README.md)。

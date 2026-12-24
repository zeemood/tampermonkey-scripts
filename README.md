# FoxBili 助手

FoxBili 助手是一个面向粉笔刷题页面的 Tampermonkey 用户脚本，按个人使用习惯编写和维护。它不是粉笔官方项目，不承诺通用性、持续更新或技术支持。

请自行评估使用风险，遵守法律法规及平台规则；因使用脚本产生的账号、数据或其他损失由使用者自行承担。

## 功能

- **复制题目**：在行测练习与解析页复制题目纯文本或图片，并支持发送到 AI 侧栏。
- **划词查词**：选中字词后查看释义、拼音与例句，兼容鼠标和平板触屏操作。
- **生词本**：收藏、搜索、导入导出查词记录，并通过 WebDAV 合并同步。
- **WebDAV 设置**：配置坚果云 WebDAV，用于生词本同步。
- **隐藏解析视频**：隐藏解析页中的视频区域。
- **使用须知**：展示使用风险、许可声明与鸣谢。
- **检查更新**：检查 GitHub 上的最新版本，在菜单和悬浮按钮显示更新提示。

## 安装

1. 安装支持用户脚本的浏览器扩展（如 Tampermonkey）。
2. 安装脚本：[FoxBili 助手](https://v4.gh-proxy.org/https://raw.githubusercontent.com/zeemood/tampermonkey-scripts/master/fenbi/fenbi.foxbili-assistant.user.js)。
3. 首次使用前请阅读脚本内的“使用须知”并确认。

## 目录

- `fenbi/`：FoxBili 助手主脚本、功能模块、样式、静态资源与第三方许可

## 开源协议

本仓库采用 [GNU Affero General Public License v3.0 only](LICENSE)（`AGPL-3.0-only`）授权。

- 本仓库的代码按“现状”提供，不附带任何明示或暗示的担保；使用风险由使用者自行承担。
- 分发本仓库代码或修改版时，须保留版权与许可声明、标明修改，并附上完整的对应源码。
- 通过网络向用户提供修改版的功能时，也须以同等方式提供完整的对应源码。
- 完整源码见 [GitHub 仓库](https://github.com/zeemood/tampermonkey-scripts)。第三方组件（如 [SnapDOM](fenbi/vendor/snapdom.LICENSE.txt)）遵循各自许可证。

## 鸣谢

开发过程中参考了以下开源工作，谨向原作者致谢：

- **试卷打印**：作者 **火焰百合**。
- **专注模式**：参考了 **PaperPage** 的设计，原作者 **VVCY**。

上述两个功能保留在开发分支，未包含在当前发布分支中。感谢原作者的开源分享，相关参考仅作学习与个人使用，与原作者及平台均无隶属、合作或授权关系。

## 赞赏

如果 FoxBili 助手确实帮到了你，可以在完全自愿的前提下微信扫码赞赏，金额随心。
赞赏不购买功能、服务或任何承诺，也不影响脚本的使用。

<p align="center">
  <img src="./fenbi/assets/wechat-donate.png" width="320" alt="微信赞赏码">
</p>

# TODO 智能学习分析系统

面向在校学生与备考人群的 Windows 桌面端学习管理软件：把学习计划做成可执行的卡片，用深度专注（锁机）模式管住分心，用内置 AI 生成计划与复盘，用数据分析让专注过程看得见、可改进。

## 核心能力

| 模块 | 说明 |
| --- | --- |
| M1 学习计划管理 | 计划卡片创建与编辑、看板/列表视图、状态流转、子任务、今日与本周视图 |
| M2 专注与锁机 | 专注会话计时、深度专注锁机、分心检测与干预、中断冷却、白名单与豁免 |
| M3 AI 学习助手 | 对话答疑、计划生成与拆解、复盘建议、模型配置（用户自备密钥） |
| M4 学习分析 | 行为数据采集、日/周/月看板、专注指数与趋势、报表导出 |
| M5 提醒通知 | 计划提醒、开始提醒、休息护眼提醒 |
| M6 数据与设置 | 本地存储与备份恢复、分类规则、系统设置与常驻 |

## 实现状态（v0.3.1）

SRS V1.0 中的 MUST / SHOULD / COULD 功能需求均已落地，可运行、可测试、可打包安装：

- M1：计划卡片增删改、看板/列表/今日/本周视图、拖拽与状态下拉流转、子任务勾选、进度条、从卡片一键开始专注、**每日/每周周期重复模板**（自动生成当日/本周实例、不与历史冲突、可一键关闭重复）；
- M2：专注/休息周期计时、暂停/继续、提前结束原因、冷却期、白名单、基于 Win32 `SetWinEventHook` 事件驱动的前台窗口监听（Fallback 200 ms 轮询）、分心应用识别、全屏置顶锁机遮罩（连续按 3 次 Esc 紧急退出）、中断记录、**会话内临时豁免申请与每日配额**（记录可查、配额用尽禁用）；
- M3：OpenAI 兼容接口配置（Base URL / 模型 / 温度 / 超时 / API 密钥 DPAPI 加密存储）、连通性测试、**流式多轮对话**（SSE 增量输出，兼容非流式服务）、AI 计划生成与预览导入、基于真实统计的复盘生成、失败降级提示；
- M4：今日/本周/本月看板、专注指数与扣分构成、**与上一周期对比**、趋势柱状图、科目占比、中断原因与分心应用统计、CSV 导出、**周报 PDF 与 PNG 图片导出**（文件名含周期标识，内容含关键指标与建议）；
- M5：每日计划提醒、休息护眼提醒、测试通知、**免打扰时段（支持跨午夜）**、通知点击回到主界面并可直接启动对应计划卡片的专注会话；
- M6：本地 JSON 持久化与每日自动备份（保留 7 份）、手动导出/导入备份、自定义分类规则、白名单、开机自启、**数据保留期自动清理**、**清空全部数据（10 秒内可撤销）**、**托盘常驻与最小化到托盘**、**五种界面色调（深色 / 蓝白 / 灰白 / 浅色调 / 护眼绿，侧边栏色点与设置页卡片均可切换）**、**全局快捷键（默认 `CommandOrControl+Alt+F`）**；
- 工程化：核心领域逻辑单测 29 项（行覆盖率 97%+、函数 100%）、electron-builder 打包（NSIS 安装包 + 便携单文件 exe）。

说明：浏览器站点级拦截仍按 BR-07 降级为“客户端窗口标题关键词规则 + 遮罩”实现，未附带可选浏览器扩展；锁机监听通过 PowerShell 调用 Win32 API 实现事件驱动，不注入或终止其他进程。

功能架构参考了开源项目 `Yasinjahantigh/FocusStudy`（MIT）的专注锁机与本地数据思路，本项目界面、数据结构与实现均按自身文档与 electron-vite 技术栈重新编写。

## 产品定位

- 平台：Windows 10 21H2+ / Windows 11（x64）
- 形态：单机、本地优先、轻量常驻的桌面客户端
- 隐私：学习行为数据不出本机；AI 请求不含行为明细；密钥加密存储
- 范围边界：不含移动端、账号体系与云端同步、社交功能、驱动级强拦截、自研模型

## 技术栈

| 层 | 选型 |
| --- | --- |
| 桌面容器 | Electron 33 |
| 界面 | React 18 + TypeScript |
| 构建 | electron-vite + Vite 5 |
| 进程通信 | contextBridge + ipcMain / ipcRenderer |

## 目录结构

```
.
├─ docs/                     项目文档（立项、范围、需求、分工、用户手册）
├─ src/
│  ├─ main/                  主进程（窗口、托盘、本地存储、AI 代理/流式、前台监听、锁机遮罩、报表导出）
│  ├─ preload/               预加载桥接（暴露白名单 API）
│  ├─ renderer/              渲染进程（React 界面）
│  │  ├─ index.html
│  │  └─ src/                App、components 业务视图与样式
│  └─ shared/                主/渲染共用类型与领域逻辑（分类、统计、计划解析、报表模板）
├─ tests/                    核心领域逻辑单元测试（vitest）
├─ build/                    Windows 打包资源（icon.ico、installer.nsh）
├─ resources/                应用图标（打包后供主进程/托盘使用）
├─ out/                      构建产物（不入库）
├─ release/                  打包产物（不入库：安装包、便携版 exe、win-unpacked）
├─ electron-builder.yml      electron-builder 打包配置
├─ vitest.config.ts          测试与覆盖率配置
├─ package.json
└─ README.md
```

## 本地运行

```bash
npm install          # 首次安装依赖
npm run dev          # 开发模式（热更新）
npm run build        # 类型检查 + 生产构建
npm run start        # 预览构建产物
npm test             # 运行单元测试（29 项）
npm run test:coverage   # 单测 + 覆盖率（核心领域逻辑 ≥ 70%）
node scripts/make-icon.ps1  # 用 PowerShell 重新生成应用图标（可选）
```

## 打包 Windows 可执行程序

```bash
npm run dist:win     # 构建并输出 NSIS 安装包 + 便携单文件 exe 到 release/
```

国内镜像环境如需显式指定（本项目 `.npmrc` 已配置）：

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
npm run dist:win
```

打包产物位于 `release/`：

| 文件 | 说明 |
| --- | --- |
| `TODO-SmartLearning-0.3.1-Setup.exe` | NSIS 安装程序：可选安装目录、创建桌面与开始菜单快捷方式，卸载时可选择是否删除本机学习数据 |
| `TODO-SmartLearning-0.3.1-Portable.exe` | 便携版单文件 exe：双击直接运行，无需安装 |
| `win-unpacked/TODO智能学习分析系统.exe` | 免安装解压目录中的主程序 |

> 说明：当前环境没有代码签名证书且账户无符号链接权限，打包配置关闭了 `signAndEditExecutable`（exe 未被重签名、主程序内嵌图标为 Electron 默认图标，安装包与便携版外壳使用项目图标）。首次运行 Windows SmartScreen 可能提示“未知发布者”，选择“更多信息 → 仍要运行”即可。

## 文档索引

| 文档 | 路径 |
| --- | --- |
| 项目章程 | `docs/startup/01-项目章程.md` |
| 软件开发委托合同 | `docs/startup/02-软件开发委托合同.md` |
| 项目招标书 | `docs/startup/03-项目招标书.md` |
| 项目投标书 | `docs/startup/04-项目投标书.md` |
| 项目立项文档（草案） | `docs/00-项目立项文档（草案）.md` |
| 项目范围说明书 | `docs/01-项目范围说明书.md` |
| 需求规格说明书 | `docs/02-需求规格说明书.md` |
| 团队角色与分工表 | `docs/03-团队角色与分工表.md` |
| 项目进度计划（MS Project 录入用） | `docs/plan/05-项目进度计划.md` |
| 进度计划配套 CSV | `docs/plan/tasks-msproject.csv` |
| 干系人登记表 | `docs/plan/06-干系人登记表.md` |
| WBS 任务工作表 | `docs/plan/07-WBS任务工作表.md` |
| 成本计划说明书—方法 1（自下而上） | `docs/plan/08-成本计划说明书-方法1.md` |
| 成本计划说明书—方法 2（类比与三点估算） | `docs/plan/09-成本计划说明书-方法2.md` |
| 质量计划说明书 | `docs/plan/10-质量计划说明书.md` |
| 配置管理计划 | `docs/plan/11-配置管理计划.md` |
| 风险管理计划 | `docs/plan/12-风险管理计划.md` |
| 项目集成计划 | `docs/plan/13-项目集成计划.md` |
| 项目数据采集与分析方案 | `docs/plan/14-项目数据采集与分析方案.md` |
| 核心计划执行控制方案 | `docs/plan/15-核心计划执行控制方案.md` |
| 用户手册 | `docs/用户手册.md` |

## 交付物（可执行程序与 Word 文档）

- 可执行程序：`release/TODO-SmartLearning-0.3.1-Setup.exe`（安装包）与 `release/TODO-SmartLearning-0.3.1-Portable.exe`（便携版）；
- `deliverables/` 目录下为按《【模板】课程设计-个人报告.docx》目录整理的 19 份独立 .docx 及 1 份整合报告，全部黑色字体、Table Grid 黑色线条表格，可由脚本重新生成：

```bash
python scripts/build_docx.py
```

## 团队

| 姓名 | 角色 |
| --- | --- |
| 宫竣涵 | 项目负责人 / 产品负责人 / AI 学习助手模块负责 |
| 田智文 | 开发负责人 / 系统架构 |
| 蒋宇玺 | 开发工程师 / 业务功能 |
| 徐尉凯 | 测试与文档负责人 / Scrum Master |
| 徐昊、姜俊豪 | 项目组成员（本阶段不分配任务） |

## 开发计划

| 迭代 | 时间 | 目标 |
| --- | --- | --- |
| Sprint 1 | 2026-12-01 ~ 12-14 | 需求基线、技术框架、M1 计划卡片可用 |
| Sprint 2 | 2026-12-15 ~ 12-28 | M2 锁机主链路、M3 AI 助手 |
| Sprint 3 | 2026-12-29 ~ 2027-01-11 | M4 看板、M5 提醒、M6 设置、测试与交付 |

## 使用约定

1. 新功能从 `main` 切功能分支开发，合并前需他人评审；
2. 提交信息使用 `feat:` / `fix:` / `docs:` / `test:` / `chore:` 前缀；
3. 不提交 `.env`、密钥、用户数据与备份文件；
4. 文档改动同步更新版本号与修订记录。

## 许可证

课程实践项目，暂未确定开源许可。

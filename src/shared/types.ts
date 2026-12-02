/** 主进程与渲染进程共享的类型定义 */

/** 运行环境信息，由主进程提供 */
export interface AppInfo {
  platform: string
  arch: string
  electron: string
  node: string
  chrome: string
  appVersion: string
}

/** 已规划的功能模块（骨架阶段用于展示，后续由真实业务数据替代） */
export interface ModuleSummary {
  id: string
  name: string
  desc: string
  sprint: string
}

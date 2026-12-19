!macro customUnInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION "是否同时删除本机的学习数据（计划、专注记录、设置与备份）？$\n选择“否”将保留数据，重新安装后可继续使用。" IDNO skip_delete_user_data
    RMDir /r "$APPDATA\todo-smart-learning"
    RMDir /r "$LOCALAPPDATA\todo-smart-learning"
    skip_delete_user_data:
  ${endIf}
!macroend

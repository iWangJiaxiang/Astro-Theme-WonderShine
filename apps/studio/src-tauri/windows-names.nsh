; Keep Tauri's install directory, uninstall key and AppUserModelID stable.
; Only rename a shortcut when it points to this installation and the destination is free.
!define STUDIO_CHINESE_NAME "奇光Studio"
; Tauri inserts the finish page before MUI_LANGUAGE defines its constants.
!define STUDIO_LANG_ZH_CN 2052
!define STUDIO_LANG_ZH_TW 1028

!macro RenameStudioShortcut folder previous next
  ${If} ${FileExists} "${folder}\${previous}.lnk"
  ${AndIfNot} ${FileExists} "${folder}\${next}.lnk"
    !insertmacro IsShortcutTarget "${folder}\${previous}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    Pop $ShortcutTargetMatches
    ${If} $ShortcutTargetMatches = 1
      Rename "${folder}\${previous}.lnk" "${folder}\${next}.lnk"
    ${EndIf}
  ${EndIf}
!macroend

; Restore the names the standard NSIS installer looks for during upgrade or removal.
!macro RestoreStudioShortcuts
  !insertmacro RenameStudioShortcut "$SMPROGRAMS" "${STUDIO_CHINESE_NAME}" "${PRODUCTNAME}"
  !insertmacro RenameStudioShortcut "$DESKTOP" "${STUDIO_CHINESE_NAME}" "${PRODUCTNAME}"
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro RestoreStudioShortcuts
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro RestoreStudioShortcuts
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $LANGUAGE = ${STUDIO_LANG_ZH_CN}
  ${OrIf} $LANGUAGE = ${STUDIO_LANG_ZH_TW}
    WriteRegStr SHCTX "${UNINSTKEY}" "DisplayName" "${STUDIO_CHINESE_NAME}"
    !insertmacro RenameStudioShortcut "$SMPROGRAMS" "${PRODUCTNAME}" "${STUDIO_CHINESE_NAME}"
    !insertmacro RenameStudioShortcut "$DESKTOP" "${PRODUCTNAME}" "${STUDIO_CHINESE_NAME}"
  ${EndIf}
!macroend

; In interactive installs the optional desktop shortcut is created on the last page.
!macro NSIS_HOOK_PREFINISHPAGE
  !define /redef MUI_FINISHPAGE_SHOWREADME_FUNCTION CreateStudioDesktopShortcut
  Function CreateStudioDesktopShortcut
    !insertmacro RenameStudioShortcut "$DESKTOP" "${STUDIO_CHINESE_NAME}" "${PRODUCTNAME}"
    Call CreateOrUpdateDesktopShortcut
    ${If} $LANGUAGE = ${STUDIO_LANG_ZH_CN}
    ${OrIf} $LANGUAGE = ${STUDIO_LANG_ZH_TW}
      !insertmacro RenameStudioShortcut "$DESKTOP" "${PRODUCTNAME}" "${STUDIO_CHINESE_NAME}"
    ${EndIf}
  FunctionEnd
!macroend

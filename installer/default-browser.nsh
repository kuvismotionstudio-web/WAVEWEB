; Registers WAVEWEB with Windows as a web browser, so it shows up in
; Settings -> Apps -> Default apps and can open http/https links and web files.
; SHCTX is HKCU for a per-user install and HKLM for an all-users install.
; Windows does not let a program make itself the default: the user picks it there.

!define WW_CLIENT "Software\Clients\StartMenuInternet\WAVEWEB"
!define WW_EXE "$INSTDIR\${APP_EXECUTABLE_FILENAME}"

!macro wwProgId NAME DESC
  WriteRegStr SHCTX "Software\Classes\${NAME}" "" "${DESC}"
  WriteRegStr SHCTX "Software\Classes\${NAME}" "FriendlyTypeName" "${DESC}"
  WriteRegStr SHCTX "Software\Classes\${NAME}\Application" "ApplicationName" "WAVEWEB"
  WriteRegStr SHCTX "Software\Classes\${NAME}\Application" "ApplicationIcon" "${WW_EXE},0"
  WriteRegStr SHCTX "Software\Classes\${NAME}\DefaultIcon" "" "${WW_EXE},0"
  WriteRegStr SHCTX "Software\Classes\${NAME}\shell\open\command" "" '"${WW_EXE}" "%1"'
!macroend

!macro customInstall
  !insertmacro wwProgId "WAVEWEBURL" "WAVEWEB URL"
  WriteRegStr SHCTX "Software\Classes\WAVEWEBURL" "URL Protocol" ""
  !insertmacro wwProgId "WAVEWEBHTML" "WAVEWEB HTML Document"

  WriteRegStr SHCTX "${WW_CLIENT}" "" "WAVEWEB"
  WriteRegStr SHCTX "${WW_CLIENT}\DefaultIcon" "" "${WW_EXE},0"
  WriteRegStr SHCTX "${WW_CLIENT}\shell\open\command" "" '"${WW_EXE}"'
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities" "ApplicationName" "WAVEWEB"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities" "ApplicationDescription" "Fast, private web browser with built-in AI"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities" "ApplicationIcon" "${WW_EXE},0"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities\StartMenu" "StartMenuInternet" "WAVEWEB"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities\URLAssociations" "http" "WAVEWEBURL"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities\URLAssociations" "https" "WAVEWEBURL"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities\FileAssociations" ".htm" "WAVEWEBHTML"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities\FileAssociations" ".html" "WAVEWEBHTML"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities\FileAssociations" ".xhtml" "WAVEWEBHTML"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities\FileAssociations" ".shtml" "WAVEWEBHTML"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities\FileAssociations" ".svg" "WAVEWEBHTML"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities\FileAssociations" ".pdf" "WAVEWEBHTML"
  WriteRegStr SHCTX "${WW_CLIENT}\Capabilities\FileAssociations" ".webp" "WAVEWEBHTML"
  WriteRegStr SHCTX "Software\RegisteredApplications" "WAVEWEB" "${WW_CLIENT}\Capabilities"

  ; Let Explorer and Settings pick up the new handler right away
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  ; An update runs the old uninstaller first; keep the registration then.
  ${ifNot} ${isUpdated}
    DeleteRegValue SHCTX "Software\RegisteredApplications" "WAVEWEB"
    DeleteRegKey SHCTX "${WW_CLIENT}"
    DeleteRegKey SHCTX "Software\Classes\WAVEWEBURL"
    DeleteRegKey SHCTX "Software\Classes\WAVEWEBHTML"
    System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ${endIf}
!macroend

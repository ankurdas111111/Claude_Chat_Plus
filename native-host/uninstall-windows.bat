@echo off
rem Removes the Claude Chat Plus local Java runner.
reg delete "HKCU\Software\Google\Chrome\NativeMessagingHosts\com.claudechatplus.javarunner" /f >nul 2>&1
reg delete "HKCU\Software\Microsoft\Edge\NativeMessagingHosts\com.claudechatplus.javarunner" /f >nul 2>&1
rmdir /s /q "%LOCALAPPDATA%\ClaudeChatPlus\JavaRunner" >nul 2>&1
echo The local Java runner was removed.
pause

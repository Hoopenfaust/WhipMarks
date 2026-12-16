' WhipMarks Launcher
' Opens WhipMarks, starting Vite first if it isn't already running.
' Run via: wscript.exe whipmarks-launch.vbs  (no console window shown)
'
' Never kills anything by port: while WhipMarks is open its own WebView holds
' connections to :5173, so a port-based kill takes down the running app's
' storage and the new window opens signed out with no classes.
Option Explicit

Dim shell, wmi, root, node, vite, appExe, running, proc
Set shell = CreateObject("WScript.Shell")
Set wmi = GetObject("winmgmts:\\.\root\cimv2")

root    = "D:\Claude Code\student-marker"
node    = "C:\Program Files\nodejs\node.exe"
vite    = root & "\node_modules\vite\bin\vite.js"
appExe  = root & "\src-tauri\target\debug\app.exe"

' Already open? Bring that window to the front instead of starting a second copy.
Set running = wmi.ExecQuery("SELECT ProcessId, ExecutablePath FROM Win32_Process WHERE Name = 'app.exe'")
For Each proc In running
    If LCase(proc.ExecutablePath & "") = LCase(appExe) Then
        shell.AppActivate proc.ProcessId
        WScript.Quit
    End If
Next

Function ViteUp()
    Dim http
    ViteUp = False
    On Error Resume Next
    Set http = CreateObject("WinHttp.WinHttpRequest.5.1")
    http.Open "GET", "http://localhost:5173", False
    http.SetTimeouts 500, 500, 500, 500
    http.Send
    If Err.Number = 0 Then ViteUp = (http.Status = 200)
    On Error GoTo 0
End Function

' -- Auto-update: rebuild the desktop app if its source changed since the last build
' Compares against a stamp written after each successful build, because cargo leaves app.exe
' untouched when nothing really changed (which would otherwise rebuild on every launch).
Dim fso, cargo, stamp, exeTime, needBuild, f, ver
Set fso = CreateObject("Scripting.FileSystemObject")
cargo = shell.ExpandEnvironmentStrings("%USERPROFILE%") & "\.cargo\bin\cargo.exe"
stamp = root & "\src-tauri\target\whipmarks-last-build.txt"
needBuild = Not fso.FileExists(appExe)
If Not needBuild Then
    exeTime = fso.GetFile(appExe).DateLastModified
    If fso.FileExists(stamp) Then
        If fso.GetFile(stamp).DateLastModified > exeTime Then exeTime = fso.GetFile(stamp).DateLastModified
    End If
    For Each f In Array("src\lib.rs", "src\main.rs", "build.rs", "Cargo.toml", "Cargo.lock", "tauri.conf.json", "tauri.windows.conf.json", "capabilities\default.json")
        If fso.FileExists(root & "\src-tauri\" & f) Then
            If fso.GetFile(root & "\src-tauri\" & f).DateLastModified > exeTime Then needBuild = True
        End If
    Next
End If
If needBuild And fso.FileExists(cargo) Then
    shell.CurrentDirectory = root & "\src-tauri"
    If shell.Run("cmd /c title Updating WhipMarks... && echo Updating WhipMarks to the latest version, this takes about a minute... && """ & cargo & """ build", 1, True) <> 0 Then
        MsgBox "WhipMarks couldn't rebuild its latest update, so the previous version will open. Tell Claude about this.", vbExclamation, "WhipMarks"
    Else
        fso.CreateTextFile(stamp, True).WriteLine Now
    End If
End If

' -- Restart Vite if it is running an old version (it reads the version only at startup)
Function ConfigVersion()
    Dim t, m, re
    t = fso.OpenTextFile(root & "\src-tauri\tauri.conf.json", 1).ReadAll
    Set re = New RegExp
    re.Pattern = """version""\s*:\s*""([^""]+)"""
    Set m = re.Execute(t)
    If m.Count > 0 Then ConfigVersion = m(0).SubMatches(0) Else ConfigVersion = ""
End Function

Function ViteServesVersion(v)
    Dim http
    ViteServesVersion = True
    On Error Resume Next
    Set http = CreateObject("WinHttp.WinHttpRequest.5.1")
    http.Open "GET", "http://localhost:5173/@vite/env", False
    http.SetTimeouts 1000, 1000, 1000, 2000
    http.Send
    If Err.Number = 0 Then ViteServesVersion = (InStr(http.ResponseText, v) > 0)
    On Error GoTo 0
End Function

' Safe here: WhipMarks isn't open (checked above), so nothing else is using Vite.
Sub StopVite()
    Dim ex, line, parts
    Set ex = shell.Exec("netstat -ano -p tcp")
    Do While Not ex.StdOut.AtEndOfStream
        line = Trim(ex.StdOut.ReadLine())
        If InStr(line, ":5173 ") > 0 And InStr(line, "LISTENING") > 0 Then
            parts = Split(line)
            shell.Run "taskkill /PID " & parts(UBound(parts)) & " /F", 0, True
        End If
    Loop
    WScript.Sleep 1000
End Sub

ver = ConfigVersion()
If ver <> "" And ViteUp() Then
    If Not ViteServesVersion(ver) Then StopVite
End If

If Not ViteUp() Then
    ' Hidden, detached Vite. --strictPort: fail rather than drift to 5174+, since the app only loads :5173.
    shell.CurrentDirectory = root
    shell.Run """" & node & """ """ & vite & """ --port 5173 --strictPort", 0, False
    Dim i
    For i = 1 To 20
        WScript.Sleep 1000
        If ViteUp() Then Exit For
    Next
End If

shell.Run """" & appExe & """", 1, False

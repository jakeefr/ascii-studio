Option Explicit
Dim studioShell, studioFiles, studioRoot, studioScript
Set studioShell = CreateObject("WScript.Shell")
Set studioFiles = CreateObject("Scripting.FileSystemObject")
studioRoot = studioFiles.GetParentFolderName(WScript.ScriptFullName)
studioScript = studioFiles.BuildPath(studioRoot, "scripts\launch.mjs")
studioShell.CurrentDirectory = studioRoot
studioShell.Run "node.exe " & Chr(34) & studioScript & Chr(34), 0, False

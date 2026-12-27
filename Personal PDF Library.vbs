' Starts Personal PDF Library without showing a command window.
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
On Error Resume Next
code = shell.Run("node ""helper\launch.js""", 0, True)
If Err.Number <> 0 Then
  MsgBox "Node.js wasn't found. Install it from nodejs.org, then try again.", 48, "Personal PDF Library"
ElseIf code <> 0 Then
  MsgBox "Personal PDF Library couldn't start. See data\helper.log in its folder.", 48, "Personal PDF Library"
End If

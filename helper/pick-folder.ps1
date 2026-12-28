# Shows the Windows folder window, or with -Pdf the one for a PDF, and prints the chosen path as base64 (UTF-8), or nothing if it was cancelled.
# Takes no other input, so nothing typed in the app can reach this script.
param([switch]$Pdf)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Windows.Forms;
[ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItem { void BindToHandler(); void GetParent(); void GetDisplayName(uint kind, [MarshalAs(UnmanagedType.LPWStr)] out string name); }
[ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFileDialog {
  [PreserveSig] int Show(IntPtr owner);
  void SetFileTypes(); void SetFileTypeIndex(); void GetFileTypeIndex(); void Advise(); void Unadvise();
  void SetOptions(uint options); void GetOptions(out uint options);
  void SetDefaultFolder(); void SetFolder(); void GetFolder(); void GetCurrentSelection(); void SetFileName(); void GetFileName();
  void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title); void SetOkButtonLabel(); void SetFileNameLabel();
  void GetResult(out IShellItem item);
}
[ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")] class FileOpenDialog { }
public static class Picker {
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  public static string PickPdf() {
    SetProcessDPIAware();
    using (var owner = new Form { TopMost = true, ShowInTaskbar = false, FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.CenterScreen, Width = 1, Height = 1, Opacity = 0 })
    using (var d = new OpenFileDialog { Title = "Choose the PDF", Filter = "PDF files (*.pdf)|*.pdf", CheckFileExists = true, RestoreDirectory = true }) {
      owner.Show(); owner.Activate();
      return d.ShowDialog(owner) == DialogResult.OK ? d.FileName : null;
    }
  }
  public static string Pick() {
    SetProcessDPIAware();
    // An unseen window that stays on top owns the folder window, so that it opens in front of the browser.
    using (var owner = new Form { TopMost = true, ShowInTaskbar = false, FormBorderStyle = FormBorderStyle.None, StartPosition = FormStartPosition.CenterScreen, Width = 1, Height = 1, Opacity = 0 }) {
      owner.Show(); owner.Activate();
      var d = (IFileDialog)new FileOpenDialog();
      uint o; d.GetOptions(out o); d.SetOptions(o | 0x20 | 0x40 | 0x8 | 0x800); // Folders only, real paths only, keep the working folder, must exist.
      d.SetTitle("Choose a folder of manuals");
      int r = d.Show(owner.Handle);
      if (r == unchecked((int)0x800704C7)) return null; // Cancelled.
      Marshal.ThrowExceptionForHR(r);
      IShellItem item; string path; d.GetResult(out item); item.GetDisplayName(0x80058000, out path);
      return path;
    }
  }
}
'@
$path = if ($Pdf) { [Picker]::PickPdf() } else { [Picker]::Pick() }
if ($path) { [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($path))) }

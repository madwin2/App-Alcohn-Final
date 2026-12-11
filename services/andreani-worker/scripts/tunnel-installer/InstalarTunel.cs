// Instalador de doble clic del túnel de la oficina (Alcohn).
// Lleva adentro, como recursos: install-office-tunnel.ps1, office-tunnel.ps1 y la
// clave compartida del túnel. Los extrae a una carpeta temporal, corre el
// instalador de PowerShell y borra la carpeta. El manifiesto pide permisos de
// administrador (aviso de Windows / UAC).
// Se compila con build-tunnel-installer.ps1 (csc.exe de .NET Framework).
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

static class InstalarTunel
{
    static readonly string[] Files = { "install-office-tunnel.ps1", "office-tunnel.ps1", "tunel_ed25519" };

    [STAThread]
    static int Main()
    {
        string dir = Path.Combine(Path.GetTempPath(), "AlcohnTunel-inst-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(dir);
            Assembly asm = Assembly.GetExecutingAssembly();
            foreach (string name in Files)
            {
                using (Stream s = asm.GetManifestResourceStream(name))
                {
                    if (s == null) throw new Exception("Falta el recurso " + name);
                    using (FileStream f = File.Create(Path.Combine(dir, name))) s.CopyTo(f);
                }
            }
            string ps = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),
                                     @"WindowsPowerShell\v1.0\powershell.exe");
            ProcessStartInfo psi = new ProcessStartInfo(ps,
                "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" +
                Path.Combine(dir, "install-office-tunnel.ps1") + "\" -Gui");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WorkingDirectory = dir;
            using (Process p = Process.Start(psi))
            {
                p.WaitForExit();
                return p.ExitCode;
            }
        }
        catch (Exception ex)
        {
            MessageBox.Show("No se pudo instalar el túnel:\n" + ex.Message, "Túnel Alcohn",
                            MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        finally
        {
            try { Directory.Delete(dir, true); } catch { }
        }
    }
}

using System;
using System.Diagnostics;
using System.Linq;
using System.Windows.Forms;

namespace IndexingService;

internal static class Program
{
    [STAThread]
    static void Main()
    {
        KillExistingInstance();

        ApplicationConfiguration.Initialize();
        Application.Run(new Form1());
    }

    private static void KillExistingInstance()
    {
        var current = Process.GetCurrentProcess();

        var existing = Process.GetProcessesByName(current.ProcessName)
            .Where(p => p.Id != current.Id);

        foreach (var p in existing)
        {
            try
            {
                p.Kill(true);
                p.WaitForExit();
            }
            catch
            {
                // ignore if already exiting
            }
        }
    }
}
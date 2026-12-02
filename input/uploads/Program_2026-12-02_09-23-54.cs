using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;

class Program
{
    static void Main()
    {
        string sourceDir = @"C:\Users\sid\Desktop\opt\dev\indexingservice\bin\Release\net7.0-windows\win-x64";
        string targetDir = @"C:\Program Files\IndexingService";
		string startupDir = @"C:\Users\sid\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Startup";
		string exePath = @"C:\Program Files\IndexingService\IndexingService.exe";

        Console.WriteLine("Installing IndexingService...");

        // 1. Ensure folder exists
        Directory.CreateDirectory(targetDir);

        // 2. Copy files
        CopyAll(new DirectoryInfo(sourceDir), new DirectoryInfo(targetDir));

		Console.WriteLine("Creating Shortcut to Desktop  ... ");
        // 3. Create shortcut
        CreateShortcut( Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Desktop), "IndexingService.lnk"), exePath);
		
		Console.WriteLine("Creating Shortcut to Startup Service ... ");
		// Startup
		CreateShortcut( Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup), "IndexingService.lnk"), exePath );

        Console.WriteLine("Installation complete. Press Any key to Exit ...");
        Console.ReadLine();
    }

    static void CopyAll(DirectoryInfo source, DirectoryInfo target)
    {
        foreach (FileInfo file in source.GetFiles())
        {
            string dest = Path.Combine(target.FullName, file.Name);
            file.CopyTo(dest, true);
        }

        foreach (DirectoryInfo dir in source.GetDirectories())
        {
            CopyAll(dir, target.CreateSubdirectory(dir.Name));
        }
    }

    static void CreateShortcut(string shortcutPath, string targetPath)
    {
        Type t = Type.GetTypeFromProgID("WScript.Shell");
        dynamic shell = Activator.CreateInstance(t);

        var shortcut = shell.CreateShortcut(shortcutPath);
        shortcut.TargetPath = targetPath;
        shortcut.Save();
    }
}
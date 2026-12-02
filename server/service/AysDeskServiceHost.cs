using System;
using System.Diagnostics;
using System.IO;
using System.ServiceProcess;
using System.Threading;

namespace AysDeskServiceHost
{
    public class AysDeskService : ServiceBase
    {
        private Process _child;
        private volatile bool _stopping = false;
        private Thread _watchdog;

        public AysDeskService()
        {
            this.ServiceName = "AysDeskServer";
            this.CanStop = true;
            this.CanShutdown = true;
        }

        protected override void OnStart(string[] args)
        {
            _stopping = false;
            _watchdog = new Thread(RunLoop) { IsBackground = true };
            _watchdog.Start();
        }

        private void RunLoop()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string serverExe = Path.Combine(baseDir, "aysdesk-server.exe");

            while (!_stopping)
            {
                try
                {
                    if (!File.Exists(serverExe))
                    {
                        Thread.Sleep(5000);
                        continue;
                    }

                    var psi = new ProcessStartInfo
                    {
                        FileName = serverExe,
                        WorkingDirectory = baseDir,
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        RedirectStandardOutput = false,
                        RedirectStandardError = false
                    };
                    psi.EnvironmentVariables["AYSDESK_NO_BROWSER"] = "true";
                    psi.EnvironmentVariables["AYSDESK_RUN_MODE"] = "service";

                    _child = Process.Start(psi);
                    if (_child != null)
                    {
                        _child.WaitForExit();
                    }
                }
                catch
                {
                    // Log sessizce atlanır, watchdog yeniden dener
                }

                if (!_stopping)
                {
                    Thread.Sleep(3000);
                }
            }
        }

        protected override void OnStop()
        {
            _stopping = true;
            try
            {
                if (_child != null && !_child.HasExited)
                {
                    _child.Kill();
                    _child.WaitForExit(5000);
                }
            }
            catch
            {
                // ignore
            }
        }

        protected override void OnShutdown()
        {
            OnStop();
        }

        public static void Main()
        {
            ServiceBase.Run(new AysDeskService());
        }
    }
}

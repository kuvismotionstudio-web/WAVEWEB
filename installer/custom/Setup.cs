// WAVEWEB — the installer's own window.
//
// This program is only the face of the installation. The real work is done by
// the regular installer (the one electron-builder makes, which automatic
// updates also use): it is carried at the end of this file, copied to a
// temporary folder, checked, and run without its own windows.
//
// File layout:  [this program][regular installer][notes][length of notes: 4 bytes]["WWSETUP1"]
// Built by installer/custom/build.mjs with the C# compiler that ships with Windows.

using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Markup;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Shell;
using System.Windows.Threading;
using Microsoft.Win32;
using Shape = System.Windows.Shapes.Shape;
using ShapePath = System.Windows.Shapes.Path;

namespace WaveSetup
{
    // ------------------------------------------------------------------
    // What is carried at the end of the file
    // ------------------------------------------------------------------
    sealed class Payload
    {
        public string ExePath;
        public long Offset, Size, Installed;
        public string Sha256 = "", Version = "", Guid = "", Exe = "", Folder = "", Name = "";
        // An update: the browser has already downloaded and checked the regular installer and
        // hands over its path; nothing is carried in this file then.
        public bool Update;
        public string UpdateDir = "";

        // What this build installs (id, file and folder names), written in at build time
        static Dictionary<string, string> Defaults()
        {
            var values = new Dictionary<string, string>();
            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Defaults.txt"))
            {
                if (stream == null) return values;
                using (var reader = new StreamReader(stream, Encoding.UTF8))
                {
                    string line;
                    while ((line = reader.ReadLine()) != null)
                    {
                        int eq = line.IndexOf('=');
                        if (eq > 0) values[line.Substring(0, eq).Trim()] = line.Substring(eq + 1).Trim();
                    }
                }
            }
            return values;
        }

        bool LooksRight()
        {
            // every value ends up in a path or a command line, so each has to look right
            if (!Regex.IsMatch(Version, @"^[0-9A-Za-z.+-]{1,40}$")) return false;
            if (!Regex.IsMatch(Guid, "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")) return false;
            if (!Regex.IsMatch(Name, @"^[0-9A-Za-z][0-9A-Za-z _.-]{0,39}$")) return false;
            if (!Regex.IsMatch(Folder, @"^[0-9A-Za-z][0-9A-Za-z _.-]{0,39}$")) return false;
            if (!Regex.IsMatch(Exe, @"^[0-9A-Za-z][0-9A-Za-z _.-]{0,59}\.exe$")) return false;
            return true;
        }

        public static Payload ForUpdate(string file, string version, string dir)
        {
            try
            {
                if (string.IsNullOrEmpty(file) || string.IsNullOrEmpty(dir)) return null;
                file = System.IO.Path.GetFullPath(file);
                dir = System.IO.Path.GetFullPath(dir).TrimEnd('\\');
                if (!file.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) || !File.Exists(file) || !Directory.Exists(dir)) return null;
                var known = Defaults();
                string guid, exe, folder, name;
                if (!known.TryGetValue("guid", out guid) || !known.TryGetValue("exe", out exe) || !known.TryGetValue("folder", out folder) || !known.TryGetValue("name", out name)) return null;
                var p = new Payload { ExePath = file, Update = true, UpdateDir = dir, Version = version ?? "", Guid = guid.ToLowerInvariant(), Exe = exe, Folder = folder, Name = name, Size = new FileInfo(file).Length };
                return p.LooksRight() ? p : null;
            }
            catch { return null; }
        }

        static void ReadFull(Stream s, byte[] buffer, int count)
        {
            int done = 0;
            while (done < count)
            {
                int n = s.Read(buffer, done, count - done);
                if (n <= 0) throw new EndOfStreamException();
                done += n;
            }
        }

        public static Payload Read(string exePath)
        {
            try
            {
                using (var fs = new FileStream(exePath, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    if (fs.Length < 64) return null;
                    var tail = new byte[12];
                    fs.Seek(-12, SeekOrigin.End);
                    ReadFull(fs, tail, 12);
                    if (Encoding.ASCII.GetString(tail, 4, 8) != "WWSETUP1") return null;
                    int notes = BitConverter.ToInt32(tail, 0);
                    if (notes <= 0 || notes > 65536 || notes + 12 > fs.Length) return null;
                    var raw = new byte[notes];
                    fs.Seek(-12 - notes, SeekOrigin.End);
                    ReadFull(fs, raw, notes);

                    var p = new Payload { ExePath = exePath };
                    foreach (var line in Encoding.UTF8.GetString(raw).Split('\n'))
                    {
                        int eq = line.IndexOf('=');
                        if (eq <= 0) continue;
                        string key = line.Substring(0, eq).Trim(), value = line.Substring(eq + 1).Trim();
                        if (key == "size") long.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out p.Size);
                        else if (key == "installed") long.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out p.Installed);
                        else if (key == "sha256") p.Sha256 = value.ToLowerInvariant();
                        else if (key == "version") p.Version = value;
                        else if (key == "guid") p.Guid = value.ToLowerInvariant();
                        else if (key == "exe") p.Exe = value;
                        else if (key == "folder") p.Folder = value;
                        else if (key == "name") p.Name = value;
                    }
                    p.Offset = fs.Length - 12 - notes - p.Size;
                    if (p.Size <= 0 || p.Offset <= 0) return null;
                    if (!Regex.IsMatch(p.Sha256, "^[0-9a-f]{64}$")) return null;
                    return p.LooksRight() ? p : null;
                }
            }
            catch { return null; }
        }
    }

    // ------------------------------------------------------------------
    // An installation that is already on this computer (the regular installer
    // keeps its folder under Software\<id>, for all users or for this one)
    // ------------------------------------------------------------------
    sealed class Existing
    {
        public bool AllUsers;
        public bool Registered = true;
        public string Dir = "", Version = "";

        static Existing Look(RegistryHive hive, RegistryView view, string guid)
        {
            try
            {
                using (var root = RegistryKey.OpenBaseKey(hive, view))
                using (var key = root.OpenSubKey("Software\\" + guid))
                {
                    if (key == null) return null;
                    var dir = key.GetValue("InstallLocation") as string;
                    if (string.IsNullOrWhiteSpace(dir)) return null;
                    var found = new Existing { AllUsers = hive == RegistryHive.LocalMachine, Dir = dir.Trim().TrimEnd('\\') };
                    using (var un = root.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\" + guid))
                    {
                        if (un != null) found.Version = (un.GetValue("DisplayVersion") as string) ?? "";
                    }
                    return found;
                }
            }
            catch { return null; }
        }

        // The installation an update is for: the folder the browser ran from. It is for all
        // users only when the registry says so for this very folder.
        public static Existing ForUpdate(Payload payload)
        {
            var found = Find(payload.Guid);
            bool same = found != null && string.Equals(found.Dir.TrimEnd('\\'), payload.UpdateDir, StringComparison.OrdinalIgnoreCase);
            return new Existing { Dir = payload.UpdateDir, AllUsers = same && found.AllUsers, Version = same ? found.Version : "", Registered = same };
        }

        public static Existing Find(string guid)
        {
            // for all users first: that is also what the regular installer picks when both exist
            return Look(RegistryHive.LocalMachine, RegistryView.Registry64, guid)
                ?? Look(RegistryHive.LocalMachine, RegistryView.Registry32, guid)
                ?? Look(RegistryHive.CurrentUser, RegistryView.Default, guid);
        }
    }

    // A problem with a message for the person, by its key in Texts
    sealed class SetupProblem : Exception
    {
        public readonly string Key;
        public readonly object[] Args;
        public SetupProblem(string key, params object[] args) : base(key) { Key = key; Args = args; }
    }

    // ------------------------------------------------------------------
    // Polish and English
    // ------------------------------------------------------------------
    static class Texts
    {
        static readonly Dictionary<string, string[]> All = new Dictionary<string, string[]>
        {
            { "window",        new[] { "Instalator WAVEWEB", "WAVEWEB Setup" } },
            { "windowUpdate",  new[] { "Aktualizacja WAVEWEB", "WAVEWEB Update" } },
            { "version",       new[] { "Wersja {0}", "Version {0}" } },
            { "otherLang",     new[] { "English", "Polski" } },
            { "minimize",      new[] { "Minimalizuj", "Minimize" } },
            { "close",         new[] { "Zamknij", "Close" } },
            { "titleNew",      new[] { "Zainstaluj WAVEWEB", "Install WAVEWEB" } },
            { "titleUpdate",   new[] { "Zaktualizuj WAVEWEB", "Update WAVEWEB" } },
            { "titleAgain",    new[] { "Zainstaluj WAVEWEB ponownie", "Reinstall WAVEWEB" } },
            { "subNew",        new[] { "Instalacja zajmie chwilę i nie wymaga restartu komputera.", "It takes a moment and the computer does not need a restart." } },
            { "subUpdate",     new[] { "Masz wersję {0}. Zainstaluję {1}, a karty, zakładki i ustawienia zostaną.", "You have version {0}. This installs {1}; your tabs, bookmarks and settings stay." } },
            { "subAgain",      new[] { "Wersja {0} jest już zainstalowana. Zainstaluję ją jeszcze raz, a Twoje dane zostaną.", "Version {0} is already installed. This installs it again; your data stays." } },
            { "noteAll",       new[] { "Ta instalacja jest dla wszystkich użytkowników, więc Windows poprosi o zgodę administratora.", "This installation is for all users, so Windows will ask for administrator approval." } },
            { "noteRunning",   new[] { "WAVEWEB jest teraz otwarty. Zostanie zamknięty na czas instalacji.", "WAVEWEB is open now. It will be closed while installing." } },
            { "options",       new[] { "Opcje instalacji", "Installation options" } },
            { "folder",        new[] { "FOLDER", "FOLDER" } },
            { "browse",        new[] { "Zmień…", "Change…" } },
            { "browseTitle",   new[] { "Wybierz folder, w którym ma być WAVEWEB", "Choose the folder for WAVEWEB" } },
            { "desktop",       new[] { "Skrót na pulpicie", "Desktop shortcut" } },
            { "allUsers",      new[] { "Dla wszystkich użytkowników tego komputera (wymaga administratora)", "For all users of this computer (needs an administrator)" } },
            { "launch",        new[] { "Uruchom WAVEWEB po instalacji", "Start WAVEWEB after installing" } },
            { "install",       new[] { "Zainstaluj", "Install" } },
            { "update",        new[] { "Zaktualizuj", "Update" } },
            { "again",         new[] { "Zainstaluj ponownie", "Reinstall" } },
            { "classic",       new[] { "Instalator klasyczny", "Classic installer" } },
            { "licence",       new[] { "Instalując, akceptujesz licencję", "By installing, you accept the licence" } },
            { "installing",    new[] { "Instaluję WAVEWEB", "Installing WAVEWEB" } },
            { "updating",      new[] { "Aktualizuję WAVEWEB do wersji {0}", "Updating WAVEWEB to version {0}" } },
            { "stClose",       new[] { "Zamykam WAVEWEB…", "Closing WAVEWEB…" } },
            { "doneUpdated",   new[] { "WAVEWEB jest zaktualizowany do wersji {0} i właśnie się uruchamia.", "WAVEWEB is updated to version {0} and is starting now." } },
            { "doneUpdatedIdle", new[] { "WAVEWEB jest zaktualizowany do wersji {0}.", "WAVEWEB is updated to version {0}." } },
            { "errUpdateTitle", new[] { "Aktualizacja się nie udała", "The update failed" } },
            { "stPrepare",     new[] { "Przygotowuję pliki…", "Preparing files…" } },
            { "stAdmin",       new[] { "Czekam na zgodę administratora…", "Waiting for administrator approval…" } },
            { "stRemove",      new[] { "Usuwam poprzednią wersję…", "Removing the previous version…" } },
            { "stCopy",        new[] { "Kopiuję pliki…", "Copying files…" } },
            { "stFinish",      new[] { "Kończę instalację…", "Finishing…" } },
            { "stClassic",     new[] { "Otwieram instalator klasyczny…", "Opening the classic installer…" } },
            { "doneTitle",     new[] { "Gotowe", "All done" } },
            { "doneSub",       new[] { "WAVEWEB {0} jest zainstalowany.", "WAVEWEB {0} is installed." } },
            { "doneStarting",  new[] { "WAVEWEB {0} jest zainstalowany i właśnie się uruchamia.", "WAVEWEB {0} is installed and is starting now." } },
            { "run",           new[] { "Uruchom WAVEWEB", "Start WAVEWEB" } },
            { "errTitle",      new[] { "Instalacja się nie udała", "Installation failed" } },
            { "retry",         new[] { "Spróbuj ponownie", "Try again" } },
            { "errCode",       new[] { "Instalator zakończył pracę z kodem {0}. Spróbuj ponownie albo użyj instalatora klasycznego.", "The installer ended with code {0}. Try again or use the classic installer." } },
            { "errMissing",    new[] { "Instalator zakończył pracę, ale programu nie ma w folderze {0}. Spróbuj ponownie albo użyj instalatora klasycznego.", "The installer finished, but the program is not in the folder {0}. Try again or use the classic installer." } },
            { "errCorrupt",    new[] { "Ten plik instalatora jest uszkodzony albo niepełny. Pobierz go jeszcze raz.", "This installer file is damaged or incomplete. Download it again." } },
            { "errUnexpected", new[] { "Coś poszło nie tak: {0}", "Something went wrong: {0}" } },
            { "errUac",        new[] { "Instalacja wymaga zgody administratora. Nic nie zostało zmienione.", "The installation needs administrator approval. Nothing was changed." } },
            { "errSpace",      new[] { "Na dysku {0} jest za mało miejsca: potrzeba około {1} MB.", "There is not enough space on drive {0}: about {1} MB is needed." } },
            { "errFolder",     new[] { "W tym folderze nie mogę zapisywać. Wybierz inny albo zaznacz instalację dla wszystkich użytkowników.", "This folder cannot be written to. Choose another one or tick the installation for all users." } },
            { "errPath",       new[] { "Podaj pełną ścieżkę folderu, na przykład C:\\Programy\\WAVEWEB.", "Enter the full path of a folder, for example C:\\Apps\\WAVEWEB." } },
            { "tip1",          new[] { "Reklamy i skrypty śledzące są blokowane od pierwszej strony.", "Ads and trackers are blocked from the first page." } },
            { "tip2",          new[] { "Obszary robocze oddzielają karty z pracy od domowych.", "Workspaces keep work tabs apart from home ones." } },
            { "tip3",          new[] { "Wave Dock trzyma komunikatory i muzykę pod ręką.", "Wave Dock keeps messengers and music at hand." } },
            { "tip4",          new[] { "Karty możesz mieć u góry albo pionowo z boku.", "Tabs can sit at the top or run down the side." } },
            { "tip5",          new[] { "Zakładki i historię przeniesiesz z innej przeglądarki.", "Bookmarks and history can be brought from another browser." } },
        };

        public static string Lang = "en";
        public static string Asked;    // the language the browser is set to, when it starts an update

        public static string T(string key, params object[] args)
        {
            string[] pair;
            if (!All.TryGetValue(key, out pair)) return key;
            string text = pair[Lang == "pl" ? 0 : 1];
            return args != null && args.Length > 0 ? string.Format(CultureInfo.InvariantCulture, text, args) : text;
        }
    }

    // ------------------------------------------------------------------
    // The window
    // ------------------------------------------------------------------
    sealed class SetupWindow : Window
    {
        enum Page { Welcome, Install, Done, Error }

        readonly Payload payload;
        readonly Existing existing;
        readonly FrameworkElement root;
        readonly string userDefault, allDefault;

        Page page = Page.Welcome;
        bool busy;
        bool optionsOpen;
        string problemKey;
        object[] problemArgs;
        string statusKey = "stPrepare";
        string errorKey = "errCorrupt";
        object[] errorArgs = new object[0];
        bool errorCanRetry;
        bool launched;
        string installedExe;
        double target, shown;
        int tip;
        readonly DispatcherTimer smooth = new DispatcherTimer(DispatcherPriority.Render);
        readonly DispatcherTimer tips = new DispatcherTimer();
        Storyboard drift, shine;
        bool still;

        T Get<T>(string name) where T : class
        {
            var found = root.FindName(name) as T;
            if (found == null) throw new InvalidOperationException("missing part: " + name);
            return found;
        }

        public SetupWindow(Payload payload, Existing existing)
        {
            this.payload = payload;
            this.existing = existing;

            using (var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("Window.xaml"))
            {
                root = (FrameworkElement)XamlReader.Load(stream);
            }
            Content = root;
            Width = 860;
            Height = 560;
            ResizeMode = ResizeMode.CanMinimize;
            WindowStyle = WindowStyle.SingleBorderWindow;
            WindowStartupLocation = WindowStartupLocation.CenterScreen;
            Background = new SolidColorBrush(Color.FromRgb(0x0B, 0x0B, 0x13));
            WindowChrome.SetWindowChrome(this, new WindowChrome
            {
                CaptionHeight = 44,
                ResizeBorderThickness = new Thickness(0),
                GlassFrameThickness = new Thickness(0),
                CornerRadius = new CornerRadius(0),
                UseAeroCaptionButtons = false,
            });

            // automated tests place the window themselves and must not take the keyboard
            var at = Environment.GetEnvironmentVariable("WAVEWEB_SETUP_TEST_POS");
            if (!string.IsNullOrEmpty(at))
            {
                var xy = at.Split(',');
                double x, y;
                if (xy.Length == 2 && double.TryParse(xy[0], NumberStyles.Float, CultureInfo.InvariantCulture, out x) && double.TryParse(xy[1], NumberStyles.Float, CultureInfo.InvariantCulture, out y))
                {
                    WindowStartupLocation = WindowStartupLocation.Manual;
                    Left = x;
                    Top = y;
                    ShowActivated = false;
                    WatchForPictures();
                }
            }

            string folderName = payload != null ? payload.Folder : "WAVEWEB";
            userDefault = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", folderName);
            allDefault = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), folderName);

            Texts.Lang = Texts.Asked ?? (CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "pl" ? "pl" : "en");
            var forced = Environment.GetEnvironmentVariable("WAVEWEB_SETUP_LANG");
            if (forced == "pl" || forced == "en") Texts.Lang = forced;

            Wire();
            if (payload != null && payload.Update)
            {
                page = Page.Install;
                statusKey = "stClose";
                busy = true;
            }
            else if (payload == null)
            {
                errorKey = "errCorrupt";
                errorCanRetry = false;
                page = Page.Error;
            }
            else
            {
                var box = Get<TextBox>("BoxFolder");
                var all = Get<CheckBox>("ChkAll");
                if (existing != null)
                {
                    // the place and the kind of an installation that exists stay as they are
                    box.Text = existing.Dir;
                    box.IsEnabled = false;
                    Get<Button>("BtnBrowse").IsEnabled = false;
                    all.IsChecked = existing.AllUsers;
                    all.IsEnabled = false;
                }
                else
                {
                    box.Text = userDefault;
                }
            }
            Apply();
            Show(page, false);

            SourceInitialized += (s, e) => Native.Dress(new WindowInteropHelper(this).Handle);
            Loaded += (s, e) => Started();
            Closing += (s, e) =>
            {
                if (busy) { e.Cancel = true; return; }
                // an update that did not go through: the browser was closed for it, so it comes back
                if (payload != null && payload.Update && !launched && !Running(existing.Dir))
                {
                    installedExe = System.IO.Path.Combine(existing.Dir, payload.Exe);
                    if (File.Exists(installedExe)) Launch();
                }
            };
            StateChanged += (s, e) =>
            {
                // nothing moves while nobody can see it
                if (drift == null) return;
                if (WindowState == WindowState.Minimized) drift.Pause(root); else drift.Resume(root);
            };
            PreviewKeyDown += (s, e) => { if (e.Key == Key.Escape && !busy) { e.Handled = true; Close(); } };
        }

        // Automated tests only: a window kept off the screen cannot be photographed from
        // outside, so it draws itself into a file when a test asks for it
        // (a file "take.txt" with the picture's path, in the folder named by WAVEWEB_SETUP_TEST_SHOTS).
        void WatchForPictures()
        {
            string dir = Environment.GetEnvironmentVariable("WAVEWEB_SETUP_TEST_SHOTS");
            if (string.IsNullOrEmpty(dir)) return;
            var watch = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(150) };
            watch.Tick += (s, e) =>
            {
                string ask = System.IO.Path.Combine(dir, "take.txt");
                if (!File.Exists(ask)) return;
                try
                {
                    string file = File.ReadAllText(ask).Trim();
                    File.Delete(ask);
                    var picture = new System.Windows.Media.Imaging.RenderTargetBitmap((int)(root.ActualWidth * 1.5), (int)(root.ActualHeight * 1.5), 144, 144, PixelFormats.Pbgra32);
                    picture.Render(root);
                    var png = new System.Windows.Media.Imaging.PngBitmapEncoder();
                    png.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(picture));
                    using (var output = File.Create(file + ".part")) png.Save(output);
                    File.Move(file + ".part", file);
                }
                catch { }
            };
            watch.Start();
        }

        // ---------- wiring ----------
        void Wire()
        {
            Get<Button>("BtnClose").Click += (s, e) => Close();
            Get<Button>("BtnMin").Click += (s, e) => WindowState = WindowState.Minimized;
            Get<Button>("BtnLang").Click += (s, e) => { Texts.Lang = Texts.Lang == "pl" ? "en" : "pl"; Apply(); };
            Get<Button>("BtnOptions").Click += (s, e) => ToggleOptions();
            Get<Button>("BtnBrowse").Click += (s, e) => Browse();
            Get<Button>("BtnInstall").Click += (s, e) => Install();
            Get<Button>("BtnClassic").Click += (s, e) => Classic();
            // The licence opens in the default browser; installing does not depend on it
            Get<Button>("BtnLicence").Click += (s, e) =>
            {
                try { Process.Start(new ProcessStartInfo("https://github.com/kuvismotionstudio-web/WAVEWEB/blob/master/LICENSE") { UseShellExecute = true }); }
                catch (Exception) { }
            };
            Get<Button>("BtnErrClassic").Click += (s, e) => Classic();
            Get<Button>("BtnRetry").Click += (s, e) =>
            {
                if (!errorCanRetry) Close();
                else if (payload.Update) UpdateNow();
                else Show(Page.Welcome, true);
            };
            Get<Button>("BtnRun").Click += (s, e) => { Launch(); Close(); };
            Get<Button>("BtnDoneClose").Click += (s, e) => Close();

            var all = Get<CheckBox>("ChkAll");
            RoutedEventHandler flipped = (s, e) =>
            {
                if (existing != null) return;
                // the suggested folder follows the choice, a folder typed by hand does not
                var box = Get<TextBox>("BoxFolder");
                bool on = all.IsChecked == true;
                if (on && SamePath(box.Text, userDefault)) box.Text = allDefault;
                if (!on && SamePath(box.Text, allDefault)) box.Text = userDefault;
                SetProblem(null);
                Apply();
            };
            all.Checked += flipped;
            all.Unchecked += flipped;
            Get<TextBox>("BoxFolder").TextChanged += (s, e) => SetProblem(null);

            smooth.Interval = TimeSpan.FromMilliseconds(33);
            smooth.Tick += (s, e) => Smooth();
            tips.Interval = TimeSpan.FromSeconds(4);
            tips.Tick += (s, e) => NextTip();
        }

        void Started()
        {
            // Windows set to show no animations (or a test asking for stillness): nothing moves on its own
            still = !SystemParameters.ClientAreaAnimation || Environment.GetEnvironmentVariable("WAVEWEB_SETUP_TEST_STILL") == "1";
            if (!still)
            {
                drift = (Storyboard)root.Resources["Drift"];
                shine = (Storyboard)root.Resources["Shine"];
                drift.Begin(root, true);
                if (page == Page.Install) shine.Begin(root, true);
            }

            if (payload != null && payload.Update) UpdateNow();
            if (still) { if (page == Page.Welcome) Get<Button>("BtnInstall").Focus(); return; }

            // the logo draws itself once
            var logo = Get<ShapePath>("LogoPath");
            double length = 0;
            var flat = logo.Data.GetFlattenedPathGeometry();
            foreach (var figure in flat.Figures)
            {
                Point from = figure.StartPoint;
                foreach (var segment in figure.Segments)
                {
                    var poly = segment as PolyLineSegment;
                    if (poly != null) { foreach (var p in poly.Points) { length += (p - from).Length; from = p; } }
                    var line = segment as LineSegment;
                    if (line != null) { length += (line.Point - from).Length; from = line.Point; }
                }
            }
            double dash = length / logo.StrokeThickness + 2;
            logo.StrokeDashArray = new DoubleCollection(new[] { dash, dash });
            var draw = new DoubleAnimation(dash, 0, TimeSpan.FromSeconds(1.2)) { EasingFunction = new CubicEase { EasingMode = EasingMode.EaseInOut } };
            draw.Completed += (s, e) => { logo.BeginAnimation(Shape.StrokeDashOffsetProperty, null); logo.StrokeDashArray = null; };
            logo.BeginAnimation(Shape.StrokeDashOffsetProperty, draw);

            if (page == Page.Welcome) Get<Button>("BtnInstall").Focus();
        }

        // ---------- words ----------
        string InstalledVersionKind()
        {
            if (existing == null) return "new";
            return existing.Version == payload.Version ? "again" : "update";
        }

        void Apply()
        {
            Title = Texts.T(payload != null && payload.Update ? "windowUpdate" : "window");
            Get<Button>("BtnLang").Content = Texts.T("otherLang");
            Get<Button>("BtnMin").ToolTip = Texts.T("minimize");
            Get<Button>("BtnClose").ToolTip = Texts.T("close");
            System.Windows.Automation.AutomationProperties.SetName(Get<Button>("BtnMin"), Texts.T("minimize"));
            System.Windows.Automation.AutomationProperties.SetName(Get<Button>("BtnClose"), Texts.T("close"));
            Get<TextBlock>("TxtVersion").Text = payload != null ? Texts.T("version", payload.Version) : "";

            if (payload != null)
            {
                string kind = InstalledVersionKind();
                Get<TextBlock>("TxtTitle").Text = Texts.T(kind == "new" ? "titleNew" : kind == "again" ? "titleAgain" : "titleUpdate");
                Get<TextBlock>("TxtSub").Text = kind == "new" ? Texts.T("subNew")
                    : kind == "again" ? Texts.T("subAgain", payload.Version)
                    : Texts.T("subUpdate", existing.Version.Length > 0 ? existing.Version : "?", payload.Version);
                Get<Button>("BtnInstall").Content = Texts.T(kind == "new" ? "install" : kind == "again" ? "again" : "update");

                bool all = Get<CheckBox>("ChkAll").IsChecked == true;
                Get<TextBlock>("TxtNoteMachine").Text = Texts.T("noteAll");
                Get<StackPanel>("NoteMachine").Visibility = existing != null && all ? Visibility.Visible : Visibility.Collapsed;
                Get<TextBlock>("TxtNoteRunning").Text = Texts.T("noteRunning");
                Get<StackPanel>("NoteRunning").Visibility = existing != null && Running(existing.Dir) ? Visibility.Visible : Visibility.Collapsed;
            }

            Get<TextBlock>("TxtOptions").Text = Texts.T("options");
            Get<TextBlock>("TxtHi1").Text = Texts.T("tip1");
            Get<TextBlock>("TxtHi2").Text = Texts.T("tip2");
            Get<TextBlock>("TxtHi3").Text = Texts.T("tip3");
            Get<TextBlock>("TxtFolderLabel").Text = Texts.T("folder");
            Get<Button>("BtnBrowse").Content = Texts.T("browse");
            Get<TextBlock>("TxtDesktop").Text = Texts.T("desktop");
            Get<TextBlock>("TxtAll").Text = Texts.T("allUsers");
            Get<TextBlock>("TxtLaunch").Text = Texts.T("launch");
            System.Windows.Automation.AutomationProperties.SetName(Get<TextBox>("BoxFolder"), Texts.T("folder"));
            System.Windows.Automation.AutomationProperties.SetName(Get<CheckBox>("ChkDesktop"), Texts.T("desktop"));
            System.Windows.Automation.AutomationProperties.SetName(Get<CheckBox>("ChkAll"), Texts.T("allUsers"));
            System.Windows.Automation.AutomationProperties.SetName(Get<CheckBox>("ChkLaunch"), Texts.T("launch"));
            System.Windows.Automation.AutomationProperties.SetName(Get<Button>("BtnOptions"), Texts.T("options"));
            Get<Button>("BtnClassic").Content = Texts.T("classic");
            Get<Button>("BtnLicence").Content = Texts.T("licence");
            Get<Button>("BtnErrClassic").Content = Texts.T("classic");
            var problem = Get<TextBlock>("TxtProblem");
            problem.Text = problemKey != null ? Texts.T(problemKey, problemArgs) : "";
            problem.Visibility = problemKey != null ? Visibility.Visible : Visibility.Collapsed;

            Get<TextBlock>("TxtInstalling").Text = payload != null && payload.Update ? Texts.T("updating", payload.Version) : Texts.T("installing");
            Get<TextBlock>("TxtStatus").Text = Texts.T(statusKey);
            Get<TextBlock>("TxtTip").Text = Texts.T("tip" + (tip % 5 + 1));

            Get<TextBlock>("TxtDoneTitle").Text = Texts.T("doneTitle");
            Get<TextBlock>("TxtDoneSub").Text = payload == null ? ""
                : payload.Update ? Texts.T(launched ? "doneUpdated" : "doneUpdatedIdle", payload.Version)
                : Texts.T(launched ? "doneStarting" : "doneSub", payload.Version);
            Get<Button>("BtnRun").Content = Texts.T("run");
            Get<Button>("BtnDoneClose").Content = Texts.T("close");

            Get<TextBlock>("TxtErrTitle").Text = Texts.T(payload != null && payload.Update ? "errUpdateTitle" : "errTitle");
            Get<TextBlock>("TxtErrText").Text = Texts.T(errorKey, errorArgs);
            Get<Button>("BtnRetry").Content = Texts.T(errorCanRetry ? "retry" : "close");
        }

        void SetProblem(string key, params object[] args)
        {
            if (key == null && problemKey == null) return;
            problemKey = key;
            problemArgs = args;
            var problem = Get<TextBlock>("TxtProblem");
            problem.Text = key != null ? Texts.T(key, args) : "";
            problem.Visibility = key != null ? Visibility.Visible : Visibility.Collapsed;
        }

        // ---------- pages ----------
        void Show(Page next, bool animate)
        {
            page = next;
            var pages = new[] { "PageWelcome", "PageInstall", "PageDone", "PageError" };
            for (int i = 0; i < pages.Length; i++)
            {
                var el = Get<Grid>(pages[i]);
                bool on = i == (int)next;
                el.Visibility = on ? Visibility.Visible : Visibility.Collapsed;
                if (on && animate) el.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(260)));
            }
            Get<Button>("BtnInstall").IsDefault = next == Page.Welcome;
            Get<Button>("BtnRun").IsDefault = next == Page.Done;
            Get<Button>("BtnRetry").IsDefault = next == Page.Error;
            Get<Button>("BtnErrClassic").Visibility = payload != null && errorKey != "errCorrupt" ? Visibility.Visible : Visibility.Collapsed;
            Get<Button>("BtnClose").IsEnabled = next != Page.Install;
            Get<Button>("BtnLang").IsEnabled = true;

            if (next == Page.Install)
            {
                if (shine != null) shine.Begin(root, true);
                smooth.Start();
                tips.Start();
            }
            else
            {
                if (shine != null) shine.Stop(root);
                smooth.Stop();
                tips.Stop();
            }
            if (next == Page.Done)
            {
                var pop = new DoubleAnimation(0.55, 1, TimeSpan.FromMilliseconds(520)) { EasingFunction = new BackEase { Amplitude = 0.6, EasingMode = EasingMode.EaseOut } };
                var scale = (ScaleTransform)root.FindName("DoneScale");
                scale.BeginAnimation(ScaleTransform.ScaleXProperty, pop);
                scale.BeginAnimation(ScaleTransform.ScaleYProperty, pop);
                Get<Button>("BtnRun").Visibility = launched ? Visibility.Collapsed : Visibility.Visible;
                Grid.SetColumnSpan(Get<Button>("BtnDoneClose"), 1);
                if (launched)
                {
                    // the browser is already starting: only "Close" remains, across the whole row
                    var close = Get<Button>("BtnDoneClose");
                    Grid.SetColumn(close, 0);
                    Grid.SetColumnSpan(close, 2);
                    close.Margin = new Thickness(0);
                    close.Focus();
                }
                else Get<Button>("BtnRun").Focus();
            }
            if (next == Page.Error) Get<Button>("BtnRetry").Focus();
            if (next == Page.Welcome && IsLoaded) Get<Button>("BtnInstall").Focus();
        }

        void ToggleOptions()
        {
            optionsOpen = !optionsOpen;
            Get<StackPanel>("OptPanel").Visibility = optionsOpen ? Visibility.Visible : Visibility.Collapsed;
            Get<StackPanel>("Highlights").Visibility = optionsOpen ? Visibility.Collapsed : Visibility.Visible;
            ((RotateTransform)root.FindName("OptArrowT")).BeginAnimation(RotateTransform.AngleProperty, new DoubleAnimation(optionsOpen ? 180 : 0, TimeSpan.FromMilliseconds(180)));
            if (optionsOpen) Get<StackPanel>("OptPanel").BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(200)));
        }

        void Browse()
        {
            using (var dialog = new System.Windows.Forms.FolderBrowserDialog())
            {
                dialog.Description = Texts.T("browseTitle");
                dialog.ShowNewFolderButton = true;
                try
                {
                    string now = Get<TextBox>("BoxFolder").Text.Trim();
                    string up = System.IO.Path.GetDirectoryName(now);
                    if (!string.IsNullOrEmpty(up) && Directory.Exists(up)) dialog.SelectedPath = up;
                }
                catch { }
                if (dialog.ShowDialog(new Native.Owner(new WindowInteropHelper(this).Handle)) != System.Windows.Forms.DialogResult.OK) return;
                string picked = dialog.SelectedPath.TrimEnd('\\');
                // the program gets a folder of its own inside the chosen one
                if (!string.Equals(System.IO.Path.GetFileName(picked), payload.Folder, StringComparison.OrdinalIgnoreCase)) picked = System.IO.Path.Combine(picked, payload.Folder);
                Get<TextBox>("BoxFolder").Text = picked;
            }
        }

        // ---------- progress ----------
        void Smooth()
        {
            // the number and the bar glide towards the real value and never go back
            if (target > shown) shown += Math.Max(0.002, (target - shown) * 0.16);
            if (shown > target) shown = target;
            Get<TextBlock>("TxtPercent").Text = ((int)Math.Floor(shown * 100)).ToString(CultureInfo.InvariantCulture);
            double width = Get<Border>("BarTrack").ActualWidth;
            Get<Border>("BarFill").Width = Math.Max(0, width * shown);
        }

        void Report(double value, string status)
        {
            Dispatcher.BeginInvoke(new Action(() =>
            {
                if (value > target) target = Math.Min(1, value);
                if (status != null && status != statusKey)
                {
                    statusKey = status;
                    Get<TextBlock>("TxtStatus").Text = Texts.T(statusKey);
                }
            }));
        }

        void NextTip()
        {
            tip++;
            var text = Get<TextBlock>("TxtTip");
            var fade = new DoubleAnimation(1, 0, TimeSpan.FromMilliseconds(220));
            fade.Completed += (s, e) =>
            {
                text.Text = Texts.T("tip" + (tip % 5 + 1));
                text.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(260)));
            };
            text.BeginAnimation(OpacityProperty, fade);
        }

        // ---------- helpers ----------
        static bool SamePath(string a, string b)
        {
            return string.Equals((a ?? "").Trim().TrimEnd('\\'), (b ?? "").Trim().TrimEnd('\\'), StringComparison.OrdinalIgnoreCase);
        }

        bool Running(string dir)
        {
            try
            {
                foreach (var process in Process.GetProcessesByName(System.IO.Path.GetFileNameWithoutExtension(payload.Exe)))
                {
                    try
                    {
                        string file = null;
                        try { file = process.MainModule.FileName; } catch { }
                        // a program we may not look into counts: it can only be the installed one
                        if (file == null || file.StartsWith(dir.TrimEnd('\\') + "\\", StringComparison.OrdinalIgnoreCase)) return true;
                    }
                    finally { process.Dispose(); }
                }
            }
            catch { }
            return false;
        }

        static long FolderSize(string dir)
        {
            long total = 0;
            try
            {
                if (!Directory.Exists(dir)) return 0;
                foreach (var file in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories))
                {
                    try { total += new FileInfo(file).Length; } catch { }
                }
            }
            catch { }
            return total;
        }

        static void RemoveFolder(string dir)
        {
            for (int i = 0; i < 6; i++)
            {
                try { if (Directory.Exists(dir)) Directory.Delete(dir, true); return; }
                catch { Thread.Sleep(300); }
            }
        }

        // Checks the chosen folder; returns it, or throws with what is wrong
        string CheckFolder(bool allUsers)
        {
            string text = Get<TextBox>("BoxFolder").Text.Trim().Trim('"').TrimEnd('\\');
            string full;
            try
            {
                if (text.Length < 4 || text.Length > 220 || !System.IO.Path.IsPathRooted(text) || text.IndexOfAny(System.IO.Path.GetInvalidPathChars()) >= 0) throw new SetupProblem("errPath");
                if (text[1] != ':' || text.IndexOf(':', 2) >= 0) throw new SetupProblem("errPath");
                full = System.IO.Path.GetFullPath(text);
                if (full.TrimEnd('\\').Length < 4) throw new SetupProblem("errPath");
            }
            catch (SetupProblem) { throw; }
            catch { throw new SetupProblem("errPath"); }

            string drive = System.IO.Path.GetPathRoot(full);
            try
            {
                long need = (long)(payload.Installed * 1.15) + payload.Size;
                var info = new DriveInfo(drive);
                if (info.IsReady && need > 0 && info.AvailableFreeSpace < need) throw new SetupProblem("errSpace", drive.TrimEnd('\\'), (need / 1048576).ToString(CultureInfo.InvariantCulture));
            }
            catch (SetupProblem) { throw; }
            catch { }

            if (!allUsers)
            {
                // without administrator rights the folder has to be one we can write to
                string made = null;
                try
                {
                    string walk = full;
                    while (!Directory.Exists(walk))
                    {
                        made = walk;
                        walk = System.IO.Path.GetDirectoryName(walk);
                        if (string.IsNullOrEmpty(walk)) throw new SetupProblem("errPath");
                    }
                    Directory.CreateDirectory(full);
                    string probe = System.IO.Path.Combine(full, ".waveweb-" + Guid.NewGuid().ToString("N").Substring(0, 8));
                    File.WriteAllBytes(probe, new byte[0]);
                    File.Delete(probe);
                }
                catch (SetupProblem) { throw; }
                catch { throw new SetupProblem("errFolder"); }
                finally
                {
                    // leave nothing behind if this folder was only made for the check
                    try { if (made != null && Directory.Exists(made) && FolderSize(made) == 0) Directory.Delete(made, true); } catch { }
                }
            }
            return full;
        }

        // Copies the regular installer out of this file and checks it byte for byte
        string Extract(Action<double> report)
        {
            string dir = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "WAVEWEB-Setup-" + Guid.NewGuid().ToString("N").Substring(0, 8));
            Directory.CreateDirectory(dir);
            string file = System.IO.Path.Combine(dir, payload.Name + "-Setup-" + payload.Version + ".exe");
            try
            {
                using (var source = new FileStream(payload.ExePath, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20))
                using (var copy = new FileStream(file, FileMode.CreateNew, FileAccess.Write, FileShare.None, 1 << 20))
                using (var sha = SHA256.Create())
                {
                    source.Seek(payload.Offset, SeekOrigin.Begin);
                    var buffer = new byte[1 << 20];
                    long left = payload.Size;
                    while (left > 0)
                    {
                        int n = source.Read(buffer, 0, (int)Math.Min(buffer.Length, left));
                        if (n <= 0) throw new SetupProblem("errCorrupt");
                        sha.TransformBlock(buffer, 0, n, null, 0);
                        copy.Write(buffer, 0, n);
                        left -= n;
                        report(1.0 - left / (double)payload.Size);
                    }
                    sha.TransformFinalBlock(buffer, 0, 0);
                    var hex = new StringBuilder(64);
                    foreach (byte b in sha.Hash) hex.Append(b.ToString("x2", CultureInfo.InvariantCulture));
                    if (hex.ToString() != payload.Sha256) throw new SetupProblem("errCorrupt");
                }
                return file;
            }
            catch
            {
                RemoveFolder(dir);
                throw;
            }
        }

        // Runs the regular installer without its windows and follows the folder as it fills
        int RunQuiet(string file, string arguments, bool elevate, string watch)
        {
            // keeps the checked file as it is until the installer is done with it
            using (new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                var start = new ProcessStartInfo(file, arguments)
                {
                    WorkingDirectory = System.IO.Path.GetDirectoryName(file),
                    UseShellExecute = elevate,
                };
                if (elevate) start.Verb = "runas";
                Process process;
                try { process = Process.Start(start); }
                catch (Win32Exception e)
                {
                    if (e.NativeErrorCode == 1223) throw new SetupProblem("errUac");   // the person said no
                    throw;
                }
                using (process)
                {
                    long expected = payload.Installed;
                    long first = FolderSize(watch), low = first;
                    bool filling = expected <= 0 || first < expected * 0.2;
                    double copyFrom = filling ? 0.14 : 0.45;
                    var clock = Stopwatch.StartNew();
                    while (!process.WaitForExit(350))
                    {
                        long size = FolderSize(watch);
                        if (size < low) low = size;
                        if (!filling && size > low + expected * 0.02) filling = true;
                        double seconds = clock.Elapsed.TotalSeconds;
                        double value;
                        string status;
                        if (expected <= 0)
                        {
                            // size unknown: only time can be shown, and it never claims to be finished
                            value = 0.10 + 0.80 * (1 - Math.Exp(-seconds / 40));
                            status = "stCopy";
                        }
                        else if (!filling)
                        {
                            double gone = first > 0 ? Math.Min(1.0, (first - size) / (double)first) : 0;
                            value = 0.10 + 0.35 * gone;
                            // the installer unpacks its files before it touches the folder, so for the
                            // first seconds nothing shrinks: time moves the bar a little meanwhile
                            value = Math.Max(value, 0.10 + 0.22 * (1 - Math.Exp(-seconds / 6)));
                            // an installer that replaces files in place never shows the folder shrink
                            if (seconds > 10) value = Math.Max(value, 0.10 + 0.70 * (1 - Math.Exp(-(seconds - 10) / 45)));
                            status = gone > 0.02 ? "stRemove" : "stPrepare";
                        }
                        else
                        {
                            double part = Math.Min(1.0, (size - low) / (double)Math.Max(1, expected - low));
                            value = copyFrom + (0.96 - copyFrom) * part;
                            status = part > 0.985 ? "stFinish" : "stCopy";
                        }
                        Report(value, status);
                    }
                    return process.ExitCode;
                }
            }
        }

        // ---------- the installation ----------
        async void Install()
        {
            if (busy || payload == null) return;
            bool allUsers = Get<CheckBox>("ChkAll").IsChecked == true;
            bool desktop = Get<CheckBox>("ChkDesktop").IsChecked == true;
            bool launch = Get<CheckBox>("ChkLaunch").IsChecked == true;
            string folder;
            string arguments = "/S " + (allUsers ? "/allusers" : "/currentuser");
            if (!desktop) arguments += " --no-desktop-shortcut";
            try
            {
                if (existing != null) folder = existing.Dir;
                else
                {
                    folder = CheckFolder(allUsers);
                    // the folder goes last and unquoted: that is how the regular installer reads it
                    if (!SamePath(folder, allUsers ? allDefault : userDefault)) arguments += " /D=" + folder;
                }
            }
            catch (SetupProblem problem)
            {
                SetProblem(problem.Key, problem.Args);
                if (!optionsOpen) ToggleOptions();
                return;
            }

            SetProblem(null);
            busy = true;
            target = 0;
            shown = 0;
            statusKey = "stPrepare";
            launched = false;
            Apply();
            Show(Page.Install, true);

            string file = null;
            try
            {
                file = await Task.Run(() => Extract(done => Report(done * 0.10, "stPrepare")));
                if (allUsers) Report(0.10, "stAdmin");
                string run = file;
                int code = await Task.Run(() => RunQuiet(run, arguments, allUsers, folder));
                string exe = System.IO.Path.Combine(folder, payload.Exe);
                if (code != 0) throw new SetupProblem("errCode", code);
                if (!File.Exists(exe)) throw new SetupProblem("errMissing", folder);
                installedExe = exe;
                Report(1, "stFinish");
                await Task.Delay(700);
                busy = false;
                if (launch) launched = Launch();
                Apply();
                Show(Page.Done, true);
            }
            catch (SetupProblem problem)
            {
                busy = false;
                if (problem.Key == "errUac")
                {
                    // nothing happened: back to the start, with the reason
                    Show(Page.Welcome, true);
                    SetProblem("errUac");
                }
                else Fail(problem.Key, problem.Args);
            }
            catch (Exception e)
            {
                busy = false;
                Fail("errUnexpected", e.Message);
            }
            finally
            {
                string leftover = file;
                if (leftover != null) { var _ = Task.Run(() => RemoveFolder(System.IO.Path.GetDirectoryName(leftover))); }
            }
        }

        // An update started by the browser: no questions, the installation it runs from is replaced
        async void UpdateNow()
        {
            busy = true;
            target = 0;
            shown = 0;
            statusKey = "stClose";
            launched = false;
            Apply();
            Show(Page.Install, false);
            string folder = existing.Dir;
            bool allUsers = existing.AllUsers;
            // "--updated" keeps shortcuts and settings as they are, as the regular update does
            string arguments = "--updated /S " + (allUsers ? "/allusers" : "/currentuser");
            if (!existing.Registered) arguments += " /D=" + folder;
            try
            {
                // the browser is closing itself: give it a moment before the installer steps in
                await Task.Run(() =>
                {
                    var clock = Stopwatch.StartNew();
                    while (Running(folder) && clock.Elapsed.TotalSeconds < 15)
                    {
                        Report(0.10 * clock.Elapsed.TotalSeconds / 15, "stClose");
                        Thread.Sleep(250);
                    }
                    // the new version takes about as much room as the one it replaces
                    long now = FolderSize(folder);
                    if (now > (50L << 20)) payload.Installed = now;
                });
                Report(0.10, allUsers ? "stAdmin" : "stPrepare");
                int code = await Task.Run(() => RunQuiet(payload.ExePath, arguments, allUsers, folder));
                string exe = System.IO.Path.Combine(folder, payload.Exe);
                if (code != 0) throw new SetupProblem("errCode", code);
                if (!File.Exists(exe)) throw new SetupProblem("errMissing", folder);
                installedExe = exe;
                Report(1, "stFinish");
                await Task.Delay(700);
                busy = false;
                launched = Launch();
                Apply();
                Show(Page.Done, true);
                if (launched)
                {
                    // the browser is back: this window has nothing more to say
                    await Task.Delay(1800);
                    Close();
                }
            }
            catch (SetupProblem problem)
            {
                busy = false;
                Fail(problem.Key, problem.Args);
            }
            catch (Exception e)
            {
                busy = false;
                Fail("errUnexpected", e.Message);
            }
        }

        void Fail(string key, params object[] args)
        {
            errorKey = key;
            errorArgs = args ?? new object[0];
            // a damaged file stays damaged: trying again or the classic installer would not help
            errorCanRetry = payload != null && key != "errCorrupt";
            Apply();
            Show(Page.Error, true);
        }

        bool Launch()
        {
            if (launched || installedExe == null) return launched;
            // automated tests with a real copy of the browser: it must not open on the screen
            if (Environment.GetEnvironmentVariable("WAVEWEB_SETUP_TEST_NOLAUNCH") == "1") { launched = true; return true; }
            try
            {
                Process.Start(new ProcessStartInfo(installedExe) { WorkingDirectory = System.IO.Path.GetDirectoryName(installedExe), UseShellExecute = true });
                launched = true;
            }
            catch { }
            return launched;
        }

        // The regular installer with its own windows, for anything this window does not offer
        async void Classic()
        {
            if (busy || payload == null) return;
            busy = true;
            target = 0;
            shown = 0;
            statusKey = "stClassic";
            Apply();
            Show(Page.Install, true);
            string file = null;
            try
            {
                bool update = payload.Update;
                file = update ? payload.ExePath : await Task.Run(() => Extract(done => Report(done, "stClassic")));
                string run = file;
                Process process;
                using (new FileStream(run, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    process = Process.Start(new ProcessStartInfo(run, update ? "--updated --force-run" : "") { WorkingDirectory = System.IO.Path.GetDirectoryName(run), UseShellExecute = true });
                }
                Hide();
                await Task.Run(() => { using (process) process.WaitForExit(); });
                busy = false;
                // the downloaded update stays where the browser keeps it; only our own copy is removed
                if (!update) await Task.Run(() => RemoveFolder(System.IO.Path.GetDirectoryName(run)));
                Close();
            }
            catch (SetupProblem problem)
            {
                busy = false;
                Show();
                Fail(problem.Key, problem.Args);
            }
            catch (Exception e)
            {
                busy = false;
                Show();
                if (file != null && !payload.Update) { string leftover = file; var _ = Task.Run(() => RemoveFolder(System.IO.Path.GetDirectoryName(leftover))); }
                var native = e as Win32Exception;
                if (native != null && native.NativeErrorCode == 1223) { if (payload.Update) Fail("errUac"); else Show(Page.Welcome, true); return; }
                Fail("errUnexpected", e.Message);
            }
        }
    }

    // ------------------------------------------------------------------
    // Small pieces of Windows the window needs
    // ------------------------------------------------------------------
    static class Native
    {
        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);
        [DllImport("user32.dll")]
        static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll")]
        static extern bool ShowWindow(IntPtr hwnd, int command);
        [DllImport("user32.dll")]
        static extern bool IsIconic(IntPtr hwnd);

        // Windows 11: rounded corners and a dark edge; older systems ignore both
        public static void Dress(IntPtr hwnd)
        {
            try
            {
                int round = 2;
                DwmSetWindowAttribute(hwnd, 33, ref round, 4);
                int edge = 0x003A2626;    // 0x00BBGGRR
                DwmSetWindowAttribute(hwnd, 34, ref edge, 4);
                int dark = 1;
                DwmSetWindowAttribute(hwnd, 20, ref dark, 4);
            }
            catch { }
        }

        public static void BringForward(IntPtr hwnd)
        {
            try
            {
                if (IsIconic(hwnd)) ShowWindow(hwnd, 9);
                SetForegroundWindow(hwnd);
            }
            catch { }
        }

        public sealed class Owner : System.Windows.Forms.IWin32Window
        {
            readonly IntPtr handle;
            public Owner(IntPtr handle) { this.handle = handle; }
            public IntPtr Handle { get { return handle; } }
        }
    }

    static class Program
    {
        [STAThread]
        static int Main()
        {
            string self = Assembly.GetExecutingAssembly().Location;
            // "--update <installer> --version <v> --dir <folder> [--lang pl|en]": started by the browser
            // to put in an update it has downloaded
            var args = Environment.GetCommandLineArgs();
            Func<string, string> arg = name => { int i = Array.IndexOf(args, name); return i > 0 && i + 1 < args.Length ? args[i + 1] : null; };
            bool update = Array.IndexOf(args, "--update") > 0;
            var payload = update ? Payload.ForUpdate(arg("--update"), arg("--version"), arg("--dir")) : Payload.Read(self);
            string lang = arg("--lang");
            if (lang == "pl" || lang == "en") Texts.Asked = lang;

            // one installer window at a time
            bool first;
            using (var only = new Mutex(true, update ? "Local\\WAVEWEB-Update-Window" : "Local\\WAVEWEB-Setup-Window", out first))
            {
                if (!first)
                {
                    try
                    {
                        var me = Process.GetCurrentProcess();
                        foreach (var other in Process.GetProcessesByName(me.ProcessName))
                        {
                            if (other.Id != me.Id && other.MainWindowHandle != IntPtr.Zero) { Native.BringForward(other.MainWindowHandle); break; }
                        }
                    }
                    catch { }
                    return 0;
                }

                var existing = payload == null ? null : payload.Update ? Existing.ForUpdate(payload) : Existing.Find(payload.Guid);
                var app = new Application { ShutdownMode = ShutdownMode.OnMainWindowClose };
                app.DispatcherUnhandledException += (s, e) =>
                {
                    e.Handled = true;
                    MessageBox.Show(e.Exception.Message, "WAVEWEB", MessageBoxButton.OK, MessageBoxImage.Error);
                    app.Shutdown(1);
                };
                var window = new SetupWindow(payload, existing);
                app.Run(window);
                GC.KeepAlive(only);
                return 0;
            }
        }
    }
}

// Writes the "all features" catalogue into the two home pages of the website.
// The list below is the single source: edit it here, then run `npm run site:features`.
// Every entry must describe something the browser really does — check it in the app first.
// The script fills the block between <!-- features:start --> and <!-- features:end -->
// and every number marked with data-fcount.
'use strict';
const fs = require('fs');
const path = require('path');

const ICONS = {
  tabs: '<rect x="3" y="5" width="18" height="14" rx="2.4"/><path d="M3 10h18M9 5v5"/>',
  find: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  privacy: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><path d="M4 4l16 16"/>',
  security: '<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
  passwords: '<circle cx="8" cy="14" r="4"/><path d="M11 11l9-9M16 6l3 3M14 8l2 2"/>',
  ai: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  tools: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L3 18v3h3l6.2-6.2a4 4 0 0 0 5.3-5.3l-2.7 2.7-2.3-.7-.7-2.3z"/>',
  media: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z"/>',
  look: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.6 1-2 2.5-2H18a3 3 0 0 0 3-3c0-5-4-9-9-9z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="8" r="1"/>',
  home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
  system: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
};

// [Polish name, Polish description, English name, English description]
const GROUPS = [
  { id: 'tabs', pl: 'Karty i okna', en: 'Tabs and windows', items: [
    ['Karty pionowe', 'Pasek kart z boku okna zamiast u góry.', 'Vertical tabs', 'The tab strip on the side of the window instead of the top.'],
    ['Przypinanie kart', 'Ważne karty przypniesz, żeby mieć je zawsze pod ręką.', 'Pinned tabs', 'Pin the tabs that matter to keep them at hand.'],
    ['Grupy kart', 'Karty w grupach z własną nazwą i kolorem.', 'Tab groups', 'Tabs in groups with their own name and colour.'],
    ['Grupowanie według stron', 'Jedno polecenie zbiera karty z tej samej witryny; własne reguły robią to same.', 'Group by site', 'One command gathers tabs from the same site; your own rules do it automatically.'],
    ['Przestrzenie robocze', 'Osobne zestawy kart, np. praca i rozrywka, każdy z własnym motywem i kolorem.', 'Workspaces', 'Separate sets of tabs, such as work and play, each with its own theme and colour.'],
    ['Wave Canvas', 'Wszystkie karty jako tablica: grupy, karteczki, minimapa i zapis całej tablicy.', 'Wave Canvas', 'All your tabs as a board: groups, sticky notes, a minimap, and the whole board can be saved.'],
    ['Podzielony ekran', 'Dwie strony obok siebie, każda z własnym paskiem adresu i przesuwanym podziałem.', 'Split view', 'Two pages side by side, each with its own address bar and a draggable divider.'],
    ['Usypianie kart', 'Nieużywane karty oddają pamięć i wracają w to samo miejsce strony.', 'Sleeping tabs', 'Unused tabs give memory back and return to the same place on the page.'],
    ['Podgląd karty', 'Po najechaniu na kartę w tle widać miniaturę strony albo tytuł i adres.', 'Tab preview', 'Hovering a background tab shows a thumbnail of the page, or its title and address.'],
    ['Podgląd linku', 'Shift+klik otwiera link w pływającym oknie zamiast w nowej karcie.', 'Link preview', 'Shift+click opens a link in a floating window instead of a new tab.'],
    ['Ostatnio zamknięte karty', 'Lista kart do przywrócenia i skrót, który otwiera ostatnią.', 'Recently closed tabs', 'A list of tabs you can bring back, and a shortcut that reopens the last one.'],
    ['Sesje', 'Zapisane zestawy kart do otwarcia innego dnia, z automatycznym zapisem.', 'Sessions', 'Saved sets of tabs to open another day, with automatic saving.'],
    ['Przywracanie po awarii', 'Po awarii albo zaniku prądu przeglądarka proponuje przywrócenie kart.', 'Crash recovery', 'After a crash or a power cut the browser offers to bring your tabs back.'],
    ['Strona jako aplikacja', 'Skrót na pulpicie z ikoną strony otwiera ją we własnym oknie, bez pasków przeglądarki. Działa razem z WAVEWEB, tylko w Windows.', 'Site as an app', 'A desktop shortcut with the site’s icon opens it in a window of its own, without the browser’s bars. Runs together with WAVEWEB, Windows only.'],
    ['Karta w osobnym oknie', 'Stronę przeniesiesz do prostego, osobnego okna i z powrotem.', 'Tab in its own window', 'Move a page into a simple window of its own, and back again.'],
    ['Menu karty', 'Duplikowanie, zamykanie kart po prawej lub pozostałych, kopiowanie adresów wszystkich kart.', 'Tab menu', 'Duplicate, close tabs to the right or all others, copy the addresses of every tab.'],
    ['Wyciszanie kart', 'Jedno polecenie wycisza albo odcisza wszystkie karty.', 'Muting tabs', 'One command mutes or unmutes every tab.'],
    ['Gesty myszy', 'Ruch z wciśniętym prawym przyciskiem: wstecz, dalej, nowa karta, zamknij kartę.', 'Mouse gestures', 'Move with the right button held: back, forward, new tab, close tab.'],
  ] },
  { id: 'find', pl: 'Adres, wyszukiwanie i historia', en: 'Address bar, search and history', items: [
    ['Podpowiedzi w pasku adresu', 'Podczas pisania pasek podpowiada strony z historii i zakładek.', 'Address bar suggestions', 'As you type, the bar suggests pages from your history and bookmarks.'],
    ['Skróty wyszukiwarek', 'Wpisz „yt koty” albo „wiki Kraków”, a wyniki otworzą się w tym serwisie. Dodasz własne.', 'Search shortcuts', 'Type “yt cats” or “wiki Kraków” and the results open on that site. You can add your own.'],
    ['Wybór wyszukiwarki', 'Google, Bing, DuckDuckGo, Brave Search albo Ecosia.', 'Choice of search engine', 'Google, Bing, DuckDuckGo, Brave Search or Ecosia.'],
    ['Paleta poleceń', 'Ctrl+K otwiera listę poleceń przeglądarki z wyszukiwaniem.', 'Command palette', 'Ctrl+K opens a searchable list of the browser’s commands.'],
    ['Pamięć przeglądania', 'Ctrl+Shift+F znajduje stronę po jej treści, nie tylko po tytule. Wszystko zostaje na dysku.', 'Browsing memory', 'Ctrl+Shift+F finds a page by what was on it, not just its title. Everything stays on your disk.'],
    ['Przewijanie czasu', 'Wcześniejsze wersje stron, na które wracasz: wczorajsza cena, starszy artykuł.', 'Time travel', 'Earlier versions of pages you return to: yesterday’s price, an older article.'],
    ['Historia', 'Ctrl+H, z wyszukiwaniem. Zapisywanie historii można wyłączyć.', 'History', 'Ctrl+H, with search. Saving history can be switched off.'],
    ['Zakładki', 'Ctrl+B, pasek zakładek oraz import i eksport do pliku HTML.', 'Bookmarks', 'Ctrl+B, a bookmarks bar, and import and export as an HTML file.'],
    ['Lista do przeczytania', 'Link zapisany na później jednym kliknięciem z menu strony.', 'Reading list', 'Save a link for later with one click from the page menu.'],
    ['Szukanie na stronie', 'Ctrl+F wyszukuje tekst na otwartej stronie.', 'Find in page', 'Ctrl+F searches the text of the open page.'],
    ['Powiększenie dla każdej witryny', 'Poziom powiększenia zapamiętuje się osobno dla każdej strony.', 'Zoom per site', 'The zoom level is remembered separately for each site.'],
    ['Menu strony', 'Otwórz link w tle albo w incognito, szukaj obrazu w Google, kopiuj adres linku lub obrazu.', 'Page menu', 'Open a link in the background or in incognito, search an image on Google, copy a link or image address.'],
    ['Pełny ekran', 'Strona na całym ekranie, bez pasków przeglądarki.', 'Full screen', 'The page on the whole screen, without the browser’s bars.'],
  ] },
  { id: 'privacy', pl: 'Prywatność', en: 'Privacy', items: [
    ['Blokowanie reklam i trackerów', 'Wbudowany filtr działa od pierwszego uruchomienia.', 'Ad and tracker blocking', 'The built-in filter works from the first launch.'],
    ['Listy filtrów', 'Subskrypcje gotowych list, w tym polskiej, własne reguły i biała lista stron.', 'Filter lists', 'Subscriptions to ready-made lists, your own rules, and an allow list of sites.'],
    ['Raport prywatności', 'Co zablokowano w ostatnich 7 dniach i kto próbował Cię śledzić.', 'Privacy report', 'What was blocked in the last 7 days and who tried to track you.'],
    ['Tryb incognito', 'Osobny, tymczasowy profil bez historii. Dane znikają po zamknięciu ostatniej karty.', 'Incognito mode', 'A separate, temporary profile with no history. Data is gone once the last tab closes.'],
    ['Bez telemetrii i bez konta', 'Przeglądarka nie zbiera statystyk użycia i nie wymaga logowania.', 'No telemetry, no account', 'The browser collects no usage statistics and needs no sign-in.'],
    ['Ochrona przed fingerprintingiem', 'Strony nie rozpoznają komputera po grafice, dźwięku ani karcie graficznej.', 'Fingerprinting protection', 'Sites cannot recognise your computer by its graphics, audio or graphics card.'],
    ['Szyfrowany DNS', 'Zapytania DNS przez Cloudflare, Google albo Quad9; można wyłączyć.', 'Encrypted DNS', 'DNS lookups through Cloudflare, Google or Quad9; can be switched off.'],
    ['Ochrona adresu IP', 'Rozmowy wideo nie zdradzają stronom lokalnego adresu IP.', 'IP address protection', 'Video calls do not reveal your local IP address to sites.'],
    ['Uprawnienia witryn', 'Kamera, mikrofon, lokalizacja i powiadomienia tylko za Twoją zgodą.', 'Site permissions', 'Camera, microphone, location and notifications only with your consent.'],
    ['Czyszczenie danych', 'Wybrane dane wyczyścisz ręcznie, przy każdym wyjściu albo dla jednej witryny.', 'Clearing data', 'Clear chosen data by hand, on every exit, or for a single site.'],
    ['Link bez śledzenia', 'Kopiuje adres strony bez parametrów śledzących.', 'Link without tracking', 'Copies the page address without tracking parameters.'],
    ['Tryb streamera', 'Przed udostępnieniem ekranu ukrywa zakładki, podpowiedzi z historii, ostatnio odwiedzane strony i pogodę, skraca adres do nazwy strony i zakrywa adresy e‑mail na stronach.', 'Streamer mode', 'Before you share the screen it hides bookmarks, history suggestions, recently visited sites and the weather, shortens the address to the site name and covers e‑mail addresses on pages.'],
  ] },
  { id: 'security', pl: 'Bezpieczeństwo', en: 'Security', items: [
    ['Ekran bezpieczeństwa', 'Zatrzymuje strony znane z phishingu i złośliwego oprogramowania.', 'Safety screen', 'Stops sites known for phishing and malware.'],
    ['Ostrzeżenie przed podróbkami adresów', 'Adres udający znany serwis zatrzymuje się na ekranie ostrzegawczym.', 'Lookalike address warning', 'An address imitating a well-known service stops at a warning screen.'],
    ['Tylko HTTPS', 'Strony otwierają się przez szyfrowane połączenie, a przy jego braku decydujesz sam.', 'HTTPS only', 'Pages open over an encrypted connection; when there is none, you decide.'],
    ['Bezpieczne pobieranie', 'Pliki, które mogą uruchomić program, są oznaczone, a przed otwarciem pada pytanie.', 'Safe downloads', 'Files that can run a program are marked, and you are asked before opening them.'],
    ['Informacje o stronie', 'Kłódka pokazuje stan połączenia, liczbę blokad i ustawienia tej witryny.', 'Site information', 'The padlock shows the connection state, blocked items and this site’s settings.'],
    ['Automatyczne aktualizacje', 'Nowe wersje pobierają się w tle i instalują przy zamknięciu.', 'Automatic updates', 'New versions download in the background and install when you close the browser.'],
  ] },
  { id: 'passwords', pl: 'Hasła i formularze', en: 'Passwords and forms', items: [
    ['WavePass', 'Menedżer haseł chroniony PIN-em. Hasła szyfrowane AES-256-GCM, tylko na Twoim dysku.', 'WavePass', 'A password manager protected by a PIN. Passwords encrypted with AES-256-GCM, only on your disk.'],
    ['Generator haseł', 'Losowe hasło o wybranej długości, z symbolami lub bez.', 'Password generator', 'A random password of the length you choose, with or without symbols.'],
    ['Autouzupełnianie logowania', 'Wpisuje zapisane dane i proponuje zapisanie nowych.', 'Login autofill', 'Fills in saved logins and offers to save new ones.'],
    ['Raport haseł', 'Pokazuje hasła, które wyciekły, są słabe albo się powtarzają.', 'Password report', 'Shows passwords that leaked, are weak, or are used more than once.'],
    ['Kody 2FA', 'WavePass pokazuje kody weryfikacji dwuetapowej i sam wpisuje je na stronie.', '2FA codes', 'WavePass shows two-step verification codes and types them into the page.'],
    ['Automatyczna blokada sejfu', 'Sejf z hasłami blokuje się po okresie bezczynności.', 'Vault auto-lock', 'The password vault locks itself after a period of inactivity.'],
    ['Dane do formularzy', 'Zestawy z imieniem, adresem, e-mailem i telefonem wypełniają formularz jednym kliknięciem.', 'Form data', 'Sets with your name, address, e-mail and phone fill a form in one click.'],
    ['Import haseł', 'Hasła z innej przeglądarki wczytasz z pliku CSV.', 'Password import', 'Bring passwords from another browser with a CSV file.'],
  ] },
  { id: 'ai', pl: 'Wave AI', en: 'Wave AI', items: [
    ['Asystent w panelu bocznym', 'Ctrl+I otwiera czat, który widzi treść otwartej strony.', 'Assistant in a side panel', 'Ctrl+I opens a chat that can see the open page.'],
    ['Model na Twoim komputerze', 'Wbudowany Qwen3 pobierasz raz; potem działa bez internetu i bez klucza.', 'A model on your computer', 'The built-in Qwen3 downloads once; after that it works offline and needs no key.'],
    ['Większy model na karcie graficznej', 'Qwen3 8B dla kart z co najmniej 12 GB pamięci.', 'A larger model on the graphics card', 'Qwen3 8B for cards with at least 12 GB of memory.'],
    ['Modele w chmurze', 'Z własnym kluczem: Claude, OpenAI, Gemini, Mistral, Grok, DeepSeek, Groq, OpenRouter.', 'Cloud models', 'With your own key: Claude, OpenAI, Gemini, Mistral, Grok, DeepSeek, Groq, OpenRouter.'],
    ['Własny serwer', 'Podłączysz Ollama, LM Studio albo inny zgodny serwer.', 'Your own server', 'Connect Ollama, LM Studio or another compatible server.'],
    ['Streszczenie strony', 'Najważniejsze punkty artykułu jednym kliknięciem.', 'Page summary', 'The key points of an article in one click.'],
    ['Tłumaczenie strony', 'Wbudowanym modelem na Twoim komputerze albo przez Tłumacza Google.', 'Page translation', 'With the built-in model on your computer, or through Google Translate.'],
    ['Wyjaśnij fragment', 'Zaznacz trudny fragment i poproś o wyjaśnienie.', 'Explain a passage', 'Select a difficult passage and ask for an explanation.'],
    ['Porównaj karty', 'Od 2 do 4 stron zestawionych w jednej tabeli.', 'Compare tabs', '2 to 4 pages set side by side in one table.'],
    ['Grupowanie kart z AI', 'W Wave Canvas asystent grupuje luźne karty tematycznie i nazywa grupy.', 'AI tab grouping', 'In Wave Canvas the assistant groups loose tabs by topic and names the groups.'],
    ['Pytania do pamięci przeglądania', 'Zapytaj o coś, a asystent odpowie na podstawie stron, które czytałeś.', 'Questions to your browsing memory', 'Ask something and the assistant answers from the pages you have read.'],
  ] },
  { id: 'tools', pl: 'Narzędzia', en: 'Tools', items: [
    ['Tryb czytania', 'Artykuł bez reklam, z liczbą słów i czasem czytania. Tekst zapiszesz do pliku.', 'Reader mode', 'An article without ads, with a word count and reading time. Save the text to a file.'],
    ['Zrzuty ekranu', 'Widoczny obszar, zaznaczony fragment albo cała przewijana strona.', 'Screenshots', 'The visible area, a selected region, or the whole scrolling page.'],
    ['Edytor zrzutów', 'Strzałka, tekst i zamazanie szczegółów przed zapisaniem lub skopiowaniem.', 'Screenshot editor', 'An arrow, text and blurring of details before you save or copy.'],
    ['Wave Dock', 'WhatsApp, Discord, Spotify albo dowolna strona jako aplikacja w panelu obok.', 'Wave Dock', 'WhatsApp, Discord, Spotify or any site as an app in a panel beside the page.'],
    ['Obserwowanie fragmentu strony', 'Zaznacz cenę lub status, a dostaniesz znać, gdy się zmieni. Do 30 fragmentów.', 'Watching part of a page', 'Select a price or a status and get told when it changes. Up to 30 items.'],
    ['Akcje na zaznaczonym tekście', 'Pasek nad zaznaczeniem: szukaj, tłumacz, zapytaj AI, notatka, kopiuj, obserwuj.', 'Actions on selected text', 'A bar above the selection: search, translate, ask AI, note, copy, watch.'],
    ['Notatki', 'Ctrl+M otwiera szybkie notatki w przeglądarce.', 'Notes', 'Ctrl+M opens quick notes in the browser.'],
    ['Historia schowka', 'Lista ostatnio skopiowanych tekstów.', 'Clipboard history', 'A list of recently copied text.'],
    ['Menedżer pobierania', 'Ctrl+J: postęp, wstrzymywanie i własny folder pobierania.', 'Download manager', 'Ctrl+J: progress, pausing, and a download folder of your choice.'],
    ['Czas na stronach', 'Ile czasu dziennie spędzasz na której stronie, z wykresem tygodnia. Dane zostają w komputerze, liczenie można wyłączyć.', 'Time on sites', 'How much time a day you spend on which site, with a chart of the week. The data stays on your computer and counting can be switched off.'],
    ['Dzienne limity stron', 'Po wykorzystaniu limitu strona jest zasłaniana i wyciszana do końca dnia; można dodać sobie 15 minut.', 'Daily site limits', 'Once a site has used up its limit it is covered and muted for the rest of the day; you can give yourself 15 more minutes.'],
    ['Rok w WAVEWEB', 'Podsumowanie roku w slajdach: czas w sieci, ulubione strony, pora dnia, muzyka i karta do zapisania jako obraz. Liczone tylko na Twoim komputerze.', 'The year in WAVEWEB', 'A summary of the year in slides: time online, favourite sites, time of day, music and a card you can save as a picture. Counted on your computer only.'],
    ['Tryb skupienia', 'Timer pracy, który do końca sesji zasłania i wycisza rozpraszające strony.', 'Focus mode', 'A work timer that covers and mutes distracting sites until the session ends.'],
    ['Udostępnianie strony', 'Link, link bez śledzenia, tytuł z linkiem, Markdown, kod QR albo e-mail.', 'Sharing a page', 'A link, a link without tracking, title with link, Markdown, a QR code or e-mail.'],
    ['Wyślij na telefon', 'Kod QR z adresem karty do zeskanowania telefonem.', 'Send to phone', 'A QR code with the tab’s address to scan with your phone.'],
    ['Rozszerzenia z Chrome Web Store', 'Instalacja przyciskiem „Dodaj do WAVEWEB”. Większość działa, aktualizują się same.', 'Extensions from the Chrome Web Store', 'Install with the “Add to WAVEWEB” button. Most work, and they update themselves.'],
    ['Skrypty użytkownika', 'Własne skrypty oraz gotowe w formacie Tampermonkey i Greasemonkey.', 'User scripts', 'Your own scripts, and ready-made ones in the Tampermonkey and Greasemonkey format.'],
    ['Własny styl strony', 'Własny CSS dla wybranej witryny, działa od razu.', 'Your own page style', 'Your own CSS for a chosen site, applied at once.'],
    ['Ciemny tryb dla każdej strony', 'Przyciemnia witryny, które same nie mają ciemnego motywu, osobno dla każdej domeny.', 'Dark mode for any site', 'Darkens sites that have no dark theme of their own, separately for each domain.'],
    ['Sprawdzanie pisowni', 'Podkreśla błędy w polach tekstowych i podpowiada poprawki.', 'Spell checking', 'Underlines mistakes in text fields and suggests corrections.'],
    ['Monitor wydajności', 'Obciążenie systemu i zasoby zużywane przez przeglądarkę.', 'Performance monitor', 'System load and the resources the browser is using.'],
    ['Narzędzia deweloperskie', 'DevTools i podgląd kodu źródłowego strony.', 'Developer tools', 'DevTools and a view of the page’s source code.'],
  ] },
  { id: 'media', pl: 'Muzyka i wideo', en: 'Music and video', items: [
    ['Mini-odtwarzacz', 'Sterowanie muzyką z dowolnej karty prosto z paska przeglądarki.', 'Mini player', 'Control music from any tab straight from the browser’s bar.'],
    ['Dźwięk i wideo na karcie', 'Prędkość od 0,25× do 4×, głośność do 400% tam, gdzie strona na to pozwala, pętla fragmentu A–B i zapis klatki filmu jako obrazu.', 'Sound and video on a tab', 'Speed from 0.25× to 4×, volume up to 400% where the site allows it, an A–B loop of a fragment, and saving a video frame as a picture.'],
    ['Korektor dźwięku', 'Dziesięć pasm i sześć gotowych ustawień dla wszystkiego, co gra w kartach, o ile strona pozwala przetwarzać swój dźwięk.', 'Sound equalizer', 'Ten bands and six presets for everything playing in tabs, as long as the page lets its sound be processed.'],
    ['Mikser głośności kart', 'Osobny suwak głośności dla każdej karty, która gra.', 'Tab volume mixer', 'A separate volume slider for each tab that is playing.'],
    ['Widmo dźwięku', 'Panel dźwięku pokazuje na żywo widmo tego, co gra.', 'Sound spectrum', 'The sound panel shows a live spectrum of what is playing.'],
    ['Pilot z telefonu', 'Telefon w tej samej sieci Wi‑Fi steruje odtwarzaniem: pauza, przewijanie, głośność, następny utwór. Bez konta i aplikacji, po zeskanowaniu kodu.', 'Phone remote', 'A phone on the same Wi‑Fi controls playback: pause, seeking, volume, next song. No account or app, just scan a code.'],
    ['Obraz w obrazie', 'Film w małym okienku zawsze na wierzchu.', 'Picture in picture', 'A video in a small window that stays on top.'],
    ['Tekst utworu', 'Panel z tekstem przewijanym razem z muzyką; kliknięcie linijki przeskakuje do tego miejsca.', 'Song lyrics', 'A panel with lyrics that scroll with the music; clicking a line jumps to that moment.'],
    ['Tekst na pełnym ekranie', 'Duży tekst grającego utworu na całym oknie.', 'Full-screen lyrics', 'The lyrics of the playing song, large, across the whole window.'],
    ['Album utworu', 'Panel pokazuje album, z którego pochodzi utwór, albo że to singiel.', 'The song’s album', 'The panel shows the album a song comes from, or that it is a single.'],
    ['Karta o wykonawcy', 'Zdjęcie, krótki opis i link do Wikipedii.', 'Artist card', 'A picture, a short description and a link to Wikipedia.'],
    ['Karta o utworze', 'Twórcy, gatunki, studio, sample, inne wersje i lista utworów z albumu, z bazy MusicBrainz.', 'Song card', 'Credits, genres, studio, samples, other versions and the album’s track list, from MusicBrainz.'],
    ['Licznik odsłuchań', 'Ile razy słuchałeś utworu; liczone tylko na Twoim komputerze.', 'Listen count', 'How many times you have listened to a song; counted on your computer only.'],
    ['Dane z Genius', 'Opis utworu, twórcy i sample z Genius, po wpisaniu własnego klucza API.', 'Genius data', 'The song’s description, credits and samples from Genius, once you enter your own API key.'],
    ['Tabliczka pamięci', 'Przy nieżyjących artystach panel pokazuje dyskretne „Ku pamięci”.', 'Memorial plate', 'For artists who have died, the panel shows a quiet “In memory”.'],
    ['Pomijanie sponsorów na YouTube', 'Przeskakuje wstawki sponsorowane; można dodać czołówki, zakończenia i autopromocję.', 'Sponsor skipping on YouTube', 'Skips sponsored segments; intros, outros and self-promotion can be added.'],
    ['Łapki w dół na YouTube', 'Szacowana liczba łapek w dół pod filmem. Domyślnie wyłączone.', 'Dislikes on YouTube', 'An estimated dislike count under the video. Off by default.'],
    ['Status na Discordzie', 'Pokazuje znajomym, czego słuchasz. Domyślnie wyłączone.', 'Discord status', 'Shows your friends what you are listening to. Off by default.'],
    ['Poświata Ambient', 'Kolory filmu lub strony delikatnie podświetlają ramkę przeglądarki.', 'Ambient glow', 'The colours of a video or page softly light the browser’s frame.'],
    ['W rytm muzyki', 'Poświata ramki i światło za zegarem nowej karty błyskają przy uderzeniach basu. Domyślnie wyłączone.', 'In time with the music', 'The glow of the frame and the light behind the new tab clock flash on bass hits. Off by default.'],
  ] },
  { id: 'look', pl: 'Wygląd', en: 'Appearance', items: [
    ['12 gotowych motywów', 'Od Karmazynu przez AMOLED po Papier, a do tego „jak w systemie”.', '12 ready-made themes', 'From Crimson through AMOLED to Paper, plus “same as the system”.'],
    ['Własny motyw', 'Wybierasz trzy kolory, reszta dobiera się sama. Motyw zapiszesz do pliku i wczytasz cudzy.', 'Your own theme', 'Pick three colours and the rest follows. Save a theme to a file or load someone else’s.'],
    ['Motyw według pory dnia', 'Jeden motyw w dzień, inny wieczorem i w nocy.', 'Theme by time of day', 'One theme during the day, another in the evening and at night.'],
    ['Kolor akcentu', 'Gotowe kolory albo dowolny własny.', 'Accent colour', 'Ready-made colours or any colour of your own.'],
    ['Kształt kart', 'Pastylki, klasyczne albo z podkreśleniem; do tego szerokość kart.', 'Tab shape', 'Pills, classic or underlined; plus the width of tabs.'],
    ['Kolor karty z ikony strony', 'Aktywna karta bierze odcień z ikony witryny.', 'Tab colour from the site icon', 'The active tab takes its tint from the site’s icon.'],
    ['Pasek adresu', 'Na całą szerokość albo węższy na środku; skrócony adres pokazuje samą domenę.', 'Address bar', 'Full width or narrower in the centre; a short address shows the domain only.'],
    ['Rogi, czcionka i rozmiar', 'Zaokrąglenie rogów, krój pisma i wielkość całego interfejsu.', 'Corners, font and size', 'Corner rounding, typeface and the size of the whole interface.'],
    ['Panele szklane lub matowe', 'Szkło rozmywa to, co pod spodem; matowe panele są pełne.', 'Glass or matte panels', 'Glass blurs what is underneath; matte panels are solid.'],
    ['Paski przewijania', 'Cienkie, szerokie, w kolorze akcentu albo ukryte.', 'Scrollbars', 'Thin, wide, in the accent colour, or hidden.'],
    ['Tryb kompaktowy', 'Niższe paski kart i nawigacji, więcej miejsca na stronę.', 'Compact mode', 'Lower tab and navigation bars, more room for the page.'],
    ['Animacje', 'Pełne, ograniczone albo wyłączone.', 'Animations', 'Full, reduced, or off.'],
    ['Okazje i święta', 'W Boże Narodzenie, Halloween, Nowy Rok i inne takie dni nowa karta wita życzeniami, a w tle pada śnieg, lecą nietoperze albo strzelają fajerwerki. Można wyłączyć.', 'Occasions and holidays', 'At Christmas, Halloween, New Year and on other such days the new tab page greets you with a wish, with snow, bats or fireworks in the background. Can be turned off.'],
    ['Własne okazje', 'Urodziny, rocznica albo premiera: nowa karta świętuje je jak święta, a wcześniej może odliczać dni.', 'Your own occasions', 'A birthday, an anniversary or a launch: the new tab page celebrates it like a holiday and can count down the days before.'],
    ['Wygląd kart incognito', 'Wyraźny zmienia kolor pasków, dyskretny zostawia je bez zmian.', 'Look of incognito tabs', 'Distinct changes the colour of the bars; discreet leaves them as they are.'],
  ] },
  { id: 'home', pl: 'Nowa karta', en: 'New tab page', items: [
    ['Zegar i powitanie', 'Godzina i powitanie dopasowane do pory dnia.', 'Clock and greeting', 'The time and a greeting that fits the time of day.'],
    ['Pogoda', 'Bieżąca pogoda dla wybranego miasta.', 'Weather', 'Current weather for the city you choose.'],
    ['Skróty', 'Kafelki ulubionych stron; nazwa i ikona uzupełniają się same.', 'Shortcuts', 'Tiles for favourite sites; the name and icon fill in by themselves.'],
    ['Ostatnio i najczęściej odwiedzane', 'Szybki powrót tam, gdzie skończyłeś.', 'Recently and most visited', 'A quick way back to where you left off.'],
    ['Myśl na dziś', 'Codziennie inny cytat.', 'Thought of the day', 'A different quote every day.'],
    ['Licznik blokad', 'Ile żądań przeglądarka zablokowała dzisiaj.', 'Blocked counter', 'How many requests the browser has blocked today.'],
    ['Tapeta', 'Własny obraz, galeria, animowany gradient albo jednolite tło, z przyciemnieniem i rozmyciem.', 'Wallpaper', 'Your own image, a gallery, an animated gradient or a plain background, with dimming and blur.'],
    ['Układ strony', 'Jedna kolumna albo dwie.', 'Page layout', 'One column or two.'],
  ] },
  { id: 'system', pl: 'Dane i system', en: 'Data and system', items: [
    ['Import z innej przeglądarki', 'Zakładki i historia z Chrome, Edge, Brave, Vivaldi, Opery albo Firefoksa.', 'Import from another browser', 'Bookmarks and history from Chrome, Edge, Brave, Vivaldi, Opera or Firefox.'],
    ['Kopia zapasowa i przenoszenie', 'Ustawienia, zakładki, sesje, notatki i hasła w jednym pliku, opcjonalnie z hasłem.', 'Backup and transfer', 'Settings, bookmarks, sessions, notes and passwords in one file, optionally with a password.'],
    ['Kopia automatyczna', 'Codziennie albo co tydzień do wybranego folderu.', 'Automatic backup', 'Daily or weekly to a folder you choose.'],
    ['Własne skróty klawiszowe', 'Własne klawisze dla 40 akcji albo wyłączenie skrótu, którego nie używasz.', 'Your own keyboard shortcuts', 'Your own keys for 40 actions, or switch off a shortcut you do not use.'],
    ['Oszczędzanie baterii', 'Przy słabej baterii zatrzymuje ozdobne animacje i szybciej usypia karty.', 'Battery saver', 'On low battery it stops decorative animations and puts tabs to sleep sooner.'],
    ['Tryb gracza', 'Na czas grania: limit prędkości sieci dla kart, wstrzymane pobieranie, niższy priorytet procesora i usypianie kart powyżej progu pamięci.', 'Gamer mode', 'While you play: a network speed limit for tabs, downloads on hold, a lower processor priority and tabs put to sleep above a memory threshold.'],
    ['Domyślna przeglądarka', 'Linki z innych programów otwierają się w WAVEWEB.', 'Default browser', 'Links from other programs open in WAVEWEB.'],
    ['Dwa języki', 'Interfejs po polsku i po angielsku.', 'Two languages', 'The interface in Polish and in English.'],
    ['Przewodnik na start', 'Pierwsze uruchomienie pomaga wybrać wygląd i przenieść swoje rzeczy.', 'A guide to start with', 'The first launch helps you pick a look and bring your things over.'],
  ] },
];

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const total = GROUPS.reduce((n, g) => n + g.items.length, 0);

function render(lang) {
  const pl = lang === 'pl';
  const T = pl
    ? { all: 'Wszystkie', search: 'Szukaj funkcji…', none: 'Nie ma takiej funkcji na liście.', cats: 'Kategorie funkcji' }
    : { all: 'All', search: 'Search features…', none: 'No such feature on the list.', cats: 'Feature categories' };
  const ind = '          ';
  const out = [];
  out.push(ind + '<div class="cat-bar reveal">');
  out.push(ind + '  <label class="cat-search">');
  out.push(ind + '    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>');
  out.push(ind + `    <input type="search" id="cat-q" placeholder="${T.search}" aria-label="${T.search}" autocomplete="off" />`);
  out.push(ind + `    <output class="cat-count" for="cat-q" aria-live="polite">${total}</output>`);
  out.push(ind + '  </label>');
  out.push(ind + `  <div class="cat-chips" role="group" aria-label="${T.cats}">`);
  out.push(ind + `    <button class="cat-chip active" type="button" data-cat="" aria-pressed="true">${T.all}<i>${total}</i></button>`);
  for (const g of GROUPS) out.push(ind + `    <button class="cat-chip" type="button" data-cat="${g.id}" aria-pressed="false">${esc(pl ? g.pl : g.en)}<i>${g.items.length}</i></button>`);
  out.push(ind + '  </div>');
  out.push(ind + '</div>');
  out.push(ind + '<div class="cat-groups">');
  for (const g of GROUPS) {
    out.push(ind + `  <section class="cat-group" data-cat="${g.id}">`);
    out.push(ind + `    <h3><span class="cat-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[g.id]}</svg></span>${esc(pl ? g.pl : g.en)}<i>${g.items.length}</i></h3>`);
    out.push(ind + '    <ul>');
    for (const it of g.items) out.push(ind + `      <li><b>${esc(pl ? it[0] : it[2])}</b><span>${esc(pl ? it[1] : it[3])}</span></li>`);
    out.push(ind + '    </ul>');
    out.push(ind + '  </section>');
  }
  out.push(ind + '</div>');
  out.push(ind + `<p class="cat-empty" hidden>${T.none}</p>`);
  return out.join('\n');
}

const root = path.join(__dirname, '..', 'website');
for (const [file, lang] of [['index.html', 'pl'], ['en/index.html', 'en']]) {
  const p = path.join(root, file);
  let html = fs.readFileSync(p, 'utf8');
  const eol = html.includes('\r\n') ? '\r\n' : '\n';
  const re = /(<!-- features:start -->)[\s\S]*?(\s*<!-- features:end -->)/;
  if (!re.test(html)) { console.error('No features block in ' + file); process.exitCode = 1; continue; }
  html = html.replace(re, (m, a, b) => a + eol + render(lang).split('\n').join(eol) + b);
  html = html.replace(/(<[^<>]*\bdata-fcount\b[^<>]*>)\d+(<)/g, '$1' + total + '$2');
  fs.writeFileSync(p, html);
  console.log(file + ': ' + total + ' features in ' + GROUPS.length + ' groups');
}

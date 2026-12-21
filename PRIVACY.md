# Polityka prywatności WAVEWEB

Ostatnia aktualizacja: 21 grudnia 2026

WAVEWEB ("aplikacja", "my") to przeglądarka internetowa z funkcjami AI.
Niniejsza polityka wyjaśnia, jakie dane aplikacja gromadzi, jak je przetwarza,
przechowuje i z kim je udostępnia.

**Najważniejsze w skrócie:**

- Aplikacja nie wymaga konta, nie ma telemetrii i nie wysyła żadnych Twoich
  danych do naszych serwerów.
- Wszystkie Twoje dane (historia, zakładki, hasła, notatki, ustawienia) są
  przechowywane **wyłącznie lokalnie** na Twoim urządzeniu.
- Hasła w menedżerze WavePass są szyfrowane lokalnie algorytmem
  **AES-256-GCM**.
- Funkcje AI działają **na Twoim urządzeniu** (lokalnie) — treść stron nie jest
  wysyłana do żadnego zewnętrznego serwisu AI.

---

## 1. Zakres

Polityka dotyczy aplikacji desktopowej WAVEWEB dla systemu Windows.
Nie dotyczy stron internetowych, które otwierasz w przeglądarce — każda z nich
ma własną politykę prywatności, a WAVEWEB tego nie kontroluje.

## 2. Jakie dane gromadzimy i gdzie są przechowywane

WAVEWEB przechowuje poniższe dane **lokalnie** na Twoim dysku
w katalogu danych aplikacji (`userData`): w systemie Windows jest to
`%APPDATA%\waveweb` (oraz katalog profile przeglądanych stron).

### 2.1 Dane przechowywane w plikach (JSON)

- **Historia przeglądania** — adresy URL, tytuły stron i znaczniki czasu.
- **Zakładki** — adresy URL, tytuły i kategorie.
- **Lista pobranych plików** — nazwy, adresy i ścieżki pobrań.
- **Ustawienia aplikacji** — np. motyw, wyszukiwarka domyślna, kolor
  akcentu, ustawienia blokowania reklam, ścieżka pobrań.
- **Sesje przeglądania** — karty i okna zapisane do przywrócenia.
- **Statystyki blokowania reklam** — liczba zablokowanych elementów.
- **Dane rozszerzeń** — przechowywane przez zainstalowane rozszerzenia
  (więcej w sekcji 9).

### 2.2 Dane przechowywane przez aplikację w magazynie przeglądarki

- Przypięte skróty i najczęściej odwiedzane witryny na nowej karcie.
- Notatki.
- Historia wyszukiwania.
- Ostatnio zamknięte karty (do ponownego otwarcia).
- Preferencje ustawień (np. pionowe karty, kolor akcentu, lista czytelnicza).

### 2.3 Dane przechowywane przez odwiedzane strony

Jak każda przeglądarka, WAVEWEB przechowuje dla odwiedzanych witryn ich
pliki cookie, pamięć lokalną (localStorage / IndexedDB) oraz inne dane
niezbędne do działania tych witryn. Dane te są lokalne dla Twojego urządzenia.

### 2.4 Dane o systemie (lokalnie)

Aplikacja odczytuje lokalnie podstawowe informacje o systemie (wersja systemu
Windows, ilość pamięci RAM, wersje Node/Chromium) — **wyłącznie** do celów
wyświetlania informacji o systemie w panelu wydajności. Dane te nie są
nigdzie wysyłane.

## 3. Automatycznie aktualizacje

Przy starcie aplikacja sprawdza na platformie **GitHub** (oficjalne
repozytorium projektu) dostępność nowszych wersji i — za Twoją zgodą przez
ustawienia — pobiera instalator aktualizacji. Wymagany jest do tego
bezpośredni kontakt Twojego urządzenia z usługą GitHub. Nie obejmuje to
wysyłania danych osobowych; przesyłane są wyłącznie zapytania o metadane
wydania (numer wersji, adres pliku).

## 4. Zasobnik / rozszerzenia filtrów blokowania treści

Funkcja blokowania reklam i trackerów działa **lokalnie** na Twoim urządzeniu.
Aby blokowanie było aktualne, aplikacja może pobierać listy filtrów ze
zdalnych adresów dostarczanych przez ich autorów, m.in.:

- EasyList (https://easylist.to)
- EasyPrivacy (https://easylist.to)
- Filtry uBlock (https://raw.githubusercontent.com/uBlockOrigin/)
- Polskie Filtry (https://raw.githubusercontent.com/MajkiIT/)

Pobieranie takich list domyślnie jest włączone, ale możesz je wyłączyć
w ustawieniach lub dodać/usunąć poszczególne subskrypcje. Pobrane listy nie
są analizowane w celu identyfikacji użytkownika.

## 5. Menedżer haseł WavePass

- Hasła i dane logowania zapisywane w WavePass są szyfrowane **lokalnie**
  algorytmem **AES-256-GCM**.
- Klucz szyfrowania jest wyprowadzany z Twojego osobistego PIN-u
  (PBKDF2, 100 000 iteracji SHA-512) i jest trzymany **wyłącznie w pamięci**
  aplikacji na czas odblokowania.
- Zaszyfrowany plik `passwords.enc` zawiera jedynie dane zaszyfrowane;
  bez Twojego PIN-u nie zawiera czytelnych haseł.
- Hasła **nigdy nie są wysyłane poza urządzenie** — ani do nas, ani do
  żadnych usług zewnętrznych.
- Pamiętaj: jeżeli zapomnisz PIN, nie ma możliwości odzyskania haseł —
  zaszyfrowany sejf zostanie zresetowany zgodnie z ustawieniami aplikacji.

## 6. Funkcje AI (asystent / tłumaczenie / generowanie)

Funkcje oparte o sztuczną inteligencję działają **lokalnie na Twoim urządzeniu**
(poprzez modele uruchamiane lokalnie w technologii Transformers.js):

- Model AI jest pobierany jednorazowo z platformy **Hugging Face Hub**
  (model "Xenova/Phi-3-mini-4k-instruct") i zapisywany lokalnie w pamięci
  podręcznej aplikacji.
- Zapytania, treść stron i jakiekolwiek dane dostarczane do modelu
  **nie są wysyłane do zewnętrznych serwisów AI** — przetwarzane są lokalnie
  na Twoim komputerze.
- Jedyny transfer sieciowy tej funkcji to jednorazowe pobranie modelu
  z Hugging Face Hub.

## 7. Widżet pogody na nowej karcie

Kiedy widżet pogody jest włączony, aplikacja pobiera prognozę z darmowego
serwisu **wttr.in** w formacie JSON. Usługa wttr.in może przybliżać lokalizację
na podstawie Twojego adresu IP lub parametrów zapytania. Żadne dane z Twojej
przeglądarki (historia, hasła, zakładki) nie są przy tym wysyłane.

## 8. Integracje ze stronami (muzyka, YouTube, Discord)

Te funkcje pytają zewnętrzne, otwarte serwisy o dane dotyczące tego, co
właśnie oglądasz lub czego słuchasz. Każdy taki serwis widzi przy tym Twój
adres IP, jak przy każdym połączeniu. Pliki cookie nie są wysyłane.
Zapytania mają nagłówek z nazwą i wersją aplikacji; zapytania do MusicBrainz
i serwisów Wikimedia zawierają też adres strony projektu, czego te serwisy
wymagają od aplikacji.

- **Tekst piosenki** — przy otwartym panelu tekstu aplikacja wysyła tytuł,
  wykonawcę i długość utworu do bazy **LRCLIB** (lrclib.net) oraz tytuł
  i wykonawcę do bazy **MusicBrainz** (musicbrainz.org), skąd pochodzi nazwa
  albumu. W karcie prywatnej aplikacja najpierw pyta o zgodę.
- **O wykonawcy** — dopiero po kliknięciu przycisku w panelu tekstu aplikacja
  wysyła nazwę wykonawcy (lub jego identyfikator z MusicBrainz) do
  **Wikidanych** i **Wikipedii**; stamtąd pobierane jest też zdjęcie.
- **Pomijanie wstawek sponsorowanych na YouTube** (domyślnie włączone, można
  wyłączyć w ustawieniach) — po otwarciu filmu aplikacja wysyła do serwisu
  **SponsorBlock** (sponsor.ajay.app) pierwsze znaki skrótu SHA-256
  identyfikatora filmu oraz wybrane rodzaje wstawek. Sam identyfikator filmu
  nie jest wysyłany. Działa także w kartach prywatnych.
- **Liczba łapek w dół na YouTube** (domyślnie wyłączone) — po włączeniu
  aplikacja wysyła identyfikator oglądanego filmu do serwisu
  **Return YouTube Dislike** (returnyoutubedislikeapi.com). Nigdy z karty
  prywatnej.
- **Status na Discordzie** (domyślnie wyłączone) — po włączeniu aplikacja
  przekazuje aplikacji Discord działającej na tym samym komputerze tytuł,
  wykonawcę, album, adres okładki i czas trwania odtwarzanej muzyki. Discord
  pokazuje to jako Twój status zgodnie z własną polityką prywatności. Nigdy
  z karty prywatnej.

## 9. Rozszerzenia

Jeżeli włączysz rozszerzenia, mają one dostęp do danych zgodnie z ich własnymi
uprawnieniami. Rozszerzenia mogą przechowywać swoje dane w lokalnym magazynie
aplikacji oraz odpytywać witryny, które odwiedzasz. Ich działanie regulują
polityki prywatności dostarczone przez autorów rozszerzeń.

## 10. Udostępnianie danych osobom trzecim

Nie sprzedajemy, nie dzierżawimy ani nie udostępniamy Twoich danych osobowych
żadnym podmiotom trzecim w celach marketingowych. Jedynymi kontaktami
sieciowymi aplikacji są te opisane w sekcjach 3, 4, 6, 7 i 8 (aktualizacje,
listy filtrów, pobranie modelu AI, widżet pogody, integracje ze stronami)
oraz ruch generowany przez strony, które samodzielnie odwiedzasz.

## 11. Prawne podstawy przetwarzania (RODO/GDPR)

Z uwagi na to, że dane opisane w tej polityce pozostają na Twoim urządzeniu
i nie są przez nic transmitowane poza przypadki opisane powyżej, WAVEWEB
w praktyce nie przetwarza Twoich danych osobowych, o których mowa w art. 4
RODO (nie zbieramy i nie przechowujemy danych osobowych na naszych serwerach).

## 12. Okres przechowywania i usuwanie danych

- Dane pozostają na Twoim urządzeniu, dopóki ich nie usuniesz.
- W menu aplikacji możesz wyczyścić dane przeglądania (historię, pliki
  cookie, pamięć podręczną, dane witryn), wyczyścić historię, usunąć
  zakładki, notatki i wpisy WavePass.
- Odinstalowanie aplikacji nie zawsze usuwa katalog danych
  (`%APPDATA%\waveweb`). Jeśli chcesz usunąć wszystkie dane, usuń ten katalog
  ręcznie po odinstalowaniu.

## 13. Bezpieczeństwo

- Hasła szyfrowane z użyciem AES-256-GCM, klucz wyprowadzony z PIN-u
  (PBKDF2-HMAC-SHA512, 100 000 iteracji), klucz trzymany tylko w pamięci.
- Komunikacja z usługami opisanymi powyżej odbywa się po HTTPS.
- Zalecamy utrzymanie systemu operacyjnego i aplikacji w aktualnej wersji.

## 14. Polityka wobec dzieci

Aplikacja nie jest kierowana do dzieci poniżej 13. roku życia i świadomie nie
gromadzi danych osobowych dzieci. Treści internetowe, do których uzyskujesz
dostęp przez WAVEWEB, mogą zawierać materiały nieodpowiednie dla nieletnich;
rodzice/opiekunowie powinni korzystać z dostępnych mechanizmów kontroli.

## 15. Zmiany w polityce prywatności

O wszelkich istotnych zmianach w tej polityce poinformujemy, aktualizując
datę w górnej części dokumentu oraz, gdy będzie to konieczne, wyświetlając
powiadomienie w aplikacji.

## 16. Kontakt

W sprawach dotyczących prywatności i niniejszej polityki możesz się z nami
skontaktować:

- Podmiot: [NAZWA PODMIOTU — do uzupełnienia]
- Adres e-mail: [ADRES E-MAIL — do uzupełnienia]
- Adres siedziby: [ADRES SIEDZIBY — do uzupełnienia]
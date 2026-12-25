# Polityka prywatności WAVEWEB

Ostatnia aktualizacja: 25 grudnia 2026 · [English version](./PRIVACY.en.md)

WAVEWEB to przeglądarka internetowa dla systemu Windows, wydawana przez AstroWorld
(„my"). Ten dokument opisuje, jakie dane przeglądarka zapisuje, z jakimi usługami
się łączy i co im przekazuje.

**Najważniejsze w skrócie**

- WAVEWEB nie wymaga konta, nie ma telemetrii ani raportów o awariach i nie wysyła
  nam żadnych danych. Nie mamy własnych serwerów, które zbierałyby dane użytkowników.
- Historia, zakładki, hasła, notatki i ustawienia są zapisane wyłącznie na Twoim
  komputerze.
- Część funkcji pyta o dane zewnętrzne usługi (na przykład o pogodę, tekst piosenki
  albo listy filtrów). Każda taka usługa jest wymieniona w sekcji 3 razem z tym, co
  dostaje. Każda z nich widzi przy tym Twój adres IP, jak przy każdym połączeniu
  w internecie.

---

## 1. Czego dotyczy ten dokument

Dotyczy aplikacji WAVEWEB dla Windows. Nie dotyczy stron, które otwierasz
w przeglądarce: każda z nich ma własne zasady, na które WAVEWEB nie ma wpływu.

## 2. Dane zapisane na Twoim komputerze

WAVEWEB zapisuje dane w katalogu danych aplikacji (`%APPDATA%\WAVEWEB`). Nie są one
nigdzie wysyłane.

- **Historia przeglądania i wyszukiwania**, zakładki, lista pobranych plików, lista
  czytelnicza, ostatnio zamknięte karty i zapisane sesje.
- **Ustawienia**, przypięte skróty i notatki.
- **Dane witryn**: pliki cookie, pamięć lokalna i pamięć podręczna stron, które
  odwiedzasz, jak w każdej przeglądarce.
- **Hasła WavePass**: zaszyfrowane algorytmem AES-256-GCM. Klucz powstaje z Twojego
  PIN-u (PBKDF2-HMAC-SHA512, 100 000 iteracji) i istnieje tylko w pamięci, dopóki
  sejf jest odblokowany. Bez PIN-u haseł nie da się odczytać ani odzyskać.
- **Dane do formularzy** (imię, adres, e-mail, telefon), jeśli je zapiszesz:
  zaszyfrowane na dysku.
- **Klucze API do usług AI**, jeśli je podasz: zaszyfrowane mechanizmem systemu
  Windows.
- **Klucz do Genius**, jeśli go podasz: zaszyfrowany mechanizmem systemu Windows.
- **Dane rozszerzeń, własnych skryptów i stylów**, które zainstalujesz.
- **Statystyki blokowania** reklam i trackerów.
- **Czas na stronach**: ile czasu danego dnia karta z daną witryną była na wierzchu,
  z ostatnich 30 dni (nigdy z kart prywatnych). Liczenie można wyłączyć, a statystyki
  wyczyścić w oknie „Czas na stronach”; kasuje je też wyczyszczenie historii
  przeglądania. Dzienne limity stron są zapisane w ustawieniach.
- **Strony zainstalowane jako aplikacje**: ich lista w ustawieniach, ikony w katalogu
  danych aplikacji i skróty na pulpicie lub w menu Start, które sam utworzysz.
- **Własne okazje** (nazwa i data), które dodasz w ustawieniach.
- **Licznik odsłuchań utworów**: tytuł, wykonawca i liczba odsłuchań muzyki granej w
  zwykłych kartach (nigdy w prywatnych). Można go wyłączyć w ustawieniach, a
  wyczyszczenie historii przeglądania kasuje go.
- **Podsumowanie roku („Rok w WAVEWEB”)**: roczne sumy, czyli czas przy poszczególnych
  witrynach oraz dla każdego dnia łączny czas, liczba otwartych stron i godziny, o
  których je otwierano (nigdy z kart prywatnych), a do tego liczba odsłuchań utworów
  w danym roku i liczba zatrzymanych reklam. Wyczyszczenie historii przeglądania
  kasuje te sumy (poza liczbą zatrzymanych reklam). Karta podsumowania staje się
  plikiem obrazu tylko wtedy, gdy sam ją zapiszesz.
- **Pilot z telefonu**: losowy kod adresu pilota i wybrana sieć. Pilot działa tylko
  wtedy, gdy go włączysz, i odpowiada wyłącznie urządzeniom z Twojej sieci lokalnej,
  które znają adres z kodem. Widzą one tytuł, wykonawcę i stan tego, co gra (nigdy z
  kart prywatnych), a przy otwartym panelu tekstu także bieżące linijki tekstu. Nic
  nie przechodzi przez internet.
- **Ustawienia dźwięku i trybów**: korektor, „W rytm muzyki”, tryb streamera i tryb
  gracza. Widmo dźwięku i ruch w rytm muzyki powstają z pomiaru dźwięku grającej
  karty wewnątrz przeglądarki; dźwięk nie jest nagrywany ani zapisywany.

Karty prywatne nie zapisują historii, a ich pliki cookie i dane witryn znikają po
zamknięciu.

## 3. Połączenia z zewnętrznymi usługami

Poza stronami, które sam otwierasz, WAVEWEB łączy się tylko z usługami z tej listy.
Zapytania nie zawierają plików cookie ani identyfikatora użytkownika.

### 3.1 Działają bez włączania

| Funkcja | Usługa | Co jest przekazywane |
|---|---|---|
| Aktualizacje przeglądarki | GitHub | Zapytanie o najnowszą wersję i pobranie instalatora. |
| Listy filtrów blokowania reklam | easylist.to, GitHub (uBlock Origin, Polskie Filtry) | Samo pobranie list. Subskrypcje można wyłączyć w ustawieniach. |
| Bezpieczny DNS (DNS over HTTPS) | domyślnie Cloudflare; do wyboru Google, Quad9 albo wyłączony | Nazwy domen, z którymi łączy się przeglądarka, zamiast do serwera DNS Twojego dostawcy internetu. |
| Ikony witryn bez własnej ikony (skróty, zakładki, nowa karta) | Google (google.com/s2/favicons) | Nazwa domeny witryny, której ikona jest potrzebna. |
| Słowniki sprawdzania pisowni | serwery Google | Pobranie słownika dla języka; pisany tekst nie jest wysyłany. |
| Pomijanie wstawek sponsorowanych na YouTube | SponsorBlock (sponsor.ajay.app) | Pierwsze znaki skrótu SHA-256 identyfikatora otwartego filmu i wybrane rodzaje wstawek; sam identyfikator nie jest wysyłany. Działa też w kartach prywatnych. Można wyłączyć w Ustawieniach → Integracje. |
| Aktualizacje rozszerzeń (gdy masz rozszerzenia z Chrome Web Store) | Google (clients2.google.com) | Identyfikatory i wersje zainstalowanych rozszerzeń, raz dziennie. |

### 3.2 Działają, gdy z nich korzystasz

| Funkcja | Usługa | Co jest przekazywane |
|---|---|---|
| Widżet pogody na nowej karcie | Open-Meteo; ipwho.is | Nazwa miasta, które wpiszesz, i jego współrzędne. Gdy miasta nie podasz, ipwho.is ustala przybliżone położenie na podstawie adresu IP. |
| Instalowanie rozszerzeń | Google (Chrome Web Store) | Identyfikator pobieranego rozszerzenia. |
| Sprawdzanie wycieków haseł (WavePass) | Have I Been Pwned (api.pwnedpasswords.com) | Pierwsze 5 znaków skrótu SHA-1 hasła. Samo hasło ani jego pełny skrót nie opuszczają komputera. |
| Tekst piosenki | LRCLIB (lrclib.net), MusicBrainz | Tytuł, wykonawca i długość utworu, przy otwartym panelu tekstu. W karcie prywatnej przeglądarka najpierw pyta. |
| Karta „O utworze" | MusicBrainz; Wikidane, Wikipedia | Do MusicBrainz: tytuł i wykonawca utworu oraz identyfikatory jego nagrania, albumu i kompozycji w tej bazie. Do Wikidanych i Wikipedii: identyfikator utworu w Wikidanych, a po kliknięciu nazwiska – to nazwisko lub identyfikator tej osoby z MusicBrainz. Wszystko dopiero po kliknięciu przycisku; w karcie prywatnej dopiero po zgodzie na wyszukanie tekstu. |
| Dane z Genius w karcie „O utworze" | Genius | Tytuł i wykonawca utworu, numer tego utworu w Genius oraz Twój klucz API. Tylko jeśli wpiszesz w ustawieniach własny klucz Genius, i dopiero po otwarciu karty; w karcie prywatnej dopiero po zgodzie na wyszukanie tekstu. Bez klucza nic nie trafia do Genius. |
| Karta „O wykonawcy" | Wikidane, Wikipedia | Nazwa wykonawcy lub jego identyfikator z MusicBrainz, dopiero po kliknięciu przycisku. |
| Wbudowany asystent AI | Hugging Face Hub | Jednorazowe pobranie wybranego modelu. Rozmowy i treść stron są przetwarzane na Twoim komputerze i nigdzie nie trafiają. |
| Asystent AI w chmurze (po podaniu własnego klucza API) | wybrany dostawca: Anthropic, OpenAI, Google, Mistral, xAI, DeepSeek, Groq, OpenRouter albo własny serwer | Twoje pytania oraz treść strony, o którą pytasz. Obowiązują zasady wybranego dostawcy. |
| Tłumaczenie strony | Google Translate | Adres albo zaznaczony tekst tłumaczonej strony, otwierane w karcie. |
| Obserwowanie stron | strony, które wskażesz | Okresowe pobranie wskazanej strony, żeby wykryć zmianę. |
| Własne skrypty | adresy podane w skrypcie | Pobranie bibliotek, których skrypt wymaga. |

### 3.3 Domyślnie wyłączone

| Funkcja | Usługa | Co jest przekazywane |
|---|---|---|
| Liczba łapek w dół na YouTube | Return YouTube Dislike (returnyoutubedislikeapi.com) | Identyfikator oglądanego filmu. Nigdy z karty prywatnej. |
| Status „Słucha" na Discordzie | aplikacja Discord na tym samym komputerze | Tytuł, wykonawca, album, adres okładki i czas trwania grającej muzyki. Discord pokazuje to jako Twój status według własnych zasad. Nigdy z karty prywatnej. |

Zapytania wysyłane przez przeglądarkę mają nagłówek z nazwą i wersją aplikacji.
Zapytania do MusicBrainz i serwisów Wikimedia zawierają też adres strony projektu,
czego te serwisy wymagają od aplikacji.

## 4. Wyszukiwarka

To, co wpisujesz w pasek adresu i zatwierdzasz jako wyszukiwanie, trafia do
wyszukiwarki ustawionej jako domyślna, na jej zasadach.

## 5. Rozszerzenia, własne skrypty i style

Rozszerzenia mają dostęp do danych zgodnie ze swoimi uprawnieniami i mogą łączyć się
z własnymi serwerami. Obowiązują je zasady ich autorów. To samo dotyczy własnych
skryptów, które instalujesz.

## 6. Udostępnianie danych

Nie zbieramy danych użytkowników, więc nie mamy czego sprzedawać ani udostępniać.
Jedyne połączenia aplikacji to te z sekcji 3 oraz ruch stron, które odwiedzasz.

## 7. RODO

Dane opisane w sekcji 2 pozostają na Twoim urządzeniu i nie mamy do nich dostępu,
więc nie przetwarzamy ich jako administrator. Usługi z sekcji 3 przetwarzają
przekazane im dane (w tym adres IP) na podstawie własnych polityk prywatności.

## 8. Przechowywanie i usuwanie

- Dane zostają na komputerze, dopóki ich nie usuniesz.
- W przeglądarce wyczyścisz historię, pliki cookie, pamięć podręczną i dane witryn
  oraz usuniesz zakładki, notatki i wpisy WavePass.
- Odinstalowanie programu może pozostawić katalog `%APPDATA%\WAVEWEB`. Usuń go
  ręcznie, jeśli chcesz skasować wszystko.

## 9. Bezpieczeństwo

- Połączenia z usługami z sekcji 3 używają HTTPS.
- Luki bezpieczeństwa można zgłaszać w sposób opisany w pliku
  [SECURITY.md](./SECURITY.md).
- Aktualizuj przeglądarkę i system: poprawki trafiają tylko do najnowszej wersji.

## 10. Dzieci

WAVEWEB nie jest kierowany do dzieci poniżej 13 lat i nie zbiera danych osobowych.
Strony otwierane w przeglądarce mogą zawierać treści nieodpowiednie dla nieletnich.

## 11. Zmiany

Zmiany tej polityki oznaczamy datą na górze dokumentu. Poprzednie wersje są
widoczne w historii repozytorium.

## 12. Kontakt

Wydawca: AstroWorld. W sprawach prywatności napisz przez zakładkę
[Issues](https://github.com/kuvismotionstudio-web/WAVEWEB/issues) w repozytorium
projektu. Nie podawaj tam danych, których nie chcesz upubliczniać.

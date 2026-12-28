# Tabela balansu (Wersja Beta)

## 1. Jednostki
Wszystkie odległości ruchu i ataku liczone są w metryce Manhattan (`|x1 - x2| + |y1 - y2|`).

| Typ | Kod na planszy | Kolor | Bazowe HP | Bazowe DMG | Ruch (`speed`) | Zasięg (`range`) | Cena bazowa +1 w Przystanku |
|---|---|---|---|---|---|---|---|
| Krasnolud | `K` | `#4A90D9` | 40 | 10 | 2 | 1 | 35 złota |
| Elf | `E` | `#4CAF50` | 18 | 7 | 2 | 3 | 40 złota |
| Asasyn | `A` | `#9C27B0` | 24 | 16 | 4 | 1 | 45 złota |

**Kara strzelca w zwarciu (Elf):** jeśli w momencie strzału na sąsiednim polu (odległość Manhattan = 1) stoi jakakolwiek żywa wroga figura, Elf zadaje `50%` obrażeń (`Math.max(1, Math.floor(dmg * 0.5))`).

## 2. Bohaterowie gracza
Aura obejmuje obszar 5x5 wokół bohatera (metryka Czebyszewa: `max(|x1 - x2|, |y1 - y2|) <= 2`).

| Bohater | Kod | Bazowe HP | Bazowe DMG | Ruch | Zasięg | Pasywna aura (Poz. 0 Tawerny) | Skalowanie z Tawerną |
|---|---|---|---|---|---|---|---|
| Wódz | `BW` | 90 | 10 | 2 | 1 | `+20% DMG` dla sojuszników w aurze | `+5% DMG` / poziom |
| Bastion | `BB` | 120 | 8 | 2 | 1 | `+25% Max HP` dla sojuszników w aurze | `+5% Max HP` / poziom |
| Zielarz | `BZ` | 100 | 8 | 2 | 2 | Sojusznicy w aurze leczą `5% Max HP` po każdej turze gracza | `+2% leczenia` / poziom |

Każdy poziom Tawerny daje dodatkowo `+15` bazowego HP wybranemu bohaterowi.

## 3. Budynki w Zamku (Meta-progresja)
Maksymalny poziom każdego budynku w wersji Beta to `5`.

| Budynek | Koszty poziomów (1 / 2 / 3 / 4 / 5) | Efekt |
|---|---|---|
| **Koszary** | 100 / 200 / 350 / 550 / 800 | Poz. 0 start: `Krasnolud x2`, `Elf x1`. Poz. 1: dodaje `Asasyn x1`. Poz. 2: `+1 Krasnolud`. Poz. 3: `+1 Elf`. Poz. 4: `+1 Asasyn`. Poz. 5: `+1` do wszystkich trzech typów. Dodatkowo każdy poziom zwiększa limit kupna jednostek na 1 Przystanku o `+1` (baza: 2 zakupy). |
| **Tawerna** | 100 / 220 / 380 / 600 / 900 | Poz. 0: odblokowany tylko `Wódz`. Poz. 1: odblokowuje `Bastiona`. Poz. 2: odblokowuje `Zielarza`. Każdy poziom wzmacnia aury i daje `+15 HP` bohaterowi. |
| **Kuźnia** | 120 / 250 / 420 / 650 / 950 | Każdy poziom daje trwałe `+8% DMG` oraz `+8% Max HP` wszystkim jednostkom gracza. |
| **Szpital** | 80 / 180 / 320 / 500 / 750 | Po każdej wygranej walce żywe jednostki i bohater automatycznie odzyskują `10% * poziom` Max HP. Koszt leczenia w Przystanku spada o `12% * poziom`. |

## 4. Ekonomia Przystanku i runa
- **Zakup posiłków w Przystanku:** cena zwerbowania `+1` jednostki rośnie z każdym zakupem wykonanym w bieżącym runie oraz z aktualną liczebnością posiadanego staku danego typu:
  - `KosztZakupu = CenaBazowa + 10 * ZakupyWRunie + 4 * PosiadanaLiczebnośćTypu`
- **Leczenie w Przystanku:** pełne uleczenie całej armii i bohatera skaluje się z numerem ukończonego piętra oraz łączną liczbą żywych jednostek w armii (pomniejszane przez zniżkę ze Szpitala; zaokrąglane w dół):
  - `KosztLeczenia = floor((25 + 15 * (UkończonePiętro - 1) + 4 * LiczbaJednostekWArmii) * (1 - 0.12 * PoziomSzpitala))`
- **Śmierć bohatera:** gracz zachowuje `30%` Złota w plecaku (zaokrąglone w dół), reszta przepada.
- **Ewakuacja w Przystanku:** gracz zachowuje `100%` Złota w plecaku.
- **Wygrana na Piętrze 3:** Złoto w plecaku mnożone przez `1.5` i przelewane do Skarbca.

## 5. Struktura Areny 1 (Wartości bazowe)

### Piętro 1
- **Kupki złota:** 2 sztuki po `16` złota
- **Spawnery:** 2 sztuki (każdy daje `+1` do innego losowego typu jednostki na tym piętrze)
- **Zwykli wrogowie (2 oddziały):**
  - Wróg 1A: Władca (HP 42, DMG 5, speed 2, range 1) + `Krasnolud x1`. Nagroda: `22` złota.
  - Wróg 1B: Władca (HP 46, DMG 5, speed 2, range 1) + `Elf x1` + `Krasnolud x1`. Nagroda: `26` złota.
- **Miniboss Piętra 1:** Dowódca (HP 68, DMG 7, speed 2, range 1) + `Krasnolud x1` + `Elf x1`. Nagroda: `46` złota.

### Piętro 2
- **Kupki złota:** 2 sztuki po `18` złota
- **Spawnery:** 2 sztuki (każdy daje `+1` do innego losowego typu jednostki na tym piętrze)
- **Zwykli wrogowie (2 oddziały):**
  - Wróg 2A: Władca (HP 56, DMG 6, speed 2, range 1) + `Krasnolud x1` + `Asasyn x1`. Nagroda: `28` złota.
  - Wróg 2B: Władca (HP 60, DMG 7, speed 2, range 1) + `Elf x1` + `Krasnolud x1`. Nagroda: `32` złota.
- **Miniboss Piętra 2:** Generał (HP 88, DMG 9, speed 2, range 1) + `Krasnolud x2` + `Elf x1` + `Asasyn x1`. Nagroda: `54` złota.

### Piętro 3
- **Kupki złota:** 2 sztuki po `20` złota
- **Spawnery:** 2 sztuki (każdy daje `+1` do innego losowego typu jednostki na tym piętrze)
- **Zwykli wrogowie (2 oddziały):**
  - Wróg 3A: Władca (HP 78, DMG 8, speed 2, range 1) + `Krasnolud x2` + `Elf x1`. Nagroda: `30` złota.
  - Wróg 3B: Władca (HP 82, DMG 9, speed 2, range 1) + `Krasnolud x2` + `Asasyn x1`. Nagroda: `32` złota.
- **Boss Ostateczny:** Arcywróg (HP 125, DMG 12, speed 2, range 2, aura `+12% DMG` dla własnych jednostek) + `Krasnolud x2` + `Elf x2` + `Asasyn x1`. Nagroda: `64` złota.

## 6. Skalowanie kolejnych Aren (Arena N >= 1)
Dla Areny o numerze `N`:
- HP i DMG wrogiego bohatera: `baza * (1 + 1.0 * (N - 1))`
- Liczebność każdego staku wroga: `baza + (N - 1)`
- Wszystkie nagrody w złocie (kupki i walki): `baza * (1 + 0.5 * (N - 1))`

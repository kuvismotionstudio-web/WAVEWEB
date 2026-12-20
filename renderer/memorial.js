// ===== WAVEWEB — artists remembered in the lyrics panel =====
// Loaded before lyrics.js. When the song that is playing is by one of these
// artists, the panel shows "Ku pamięci" with a burning candle under the name.
//
// Rules for this list:
//   - a name goes in only when the death is beyond doubt: reported by the press,
//     never on a guess or a rumour;
//   - only people, never bands (a band goes on without its singer);
//   - only names nobody else in music goes by. A name other artists carry too
//     ("Salvador", "Magik", "Kora", "Prodigy", "Selena") goes into "shared" with
//     the artist's own songs or channel, or stays out, so the candle never lands
//     on somebody who is alive.
// Names are compared without regard to case, accents and punctuation.
'use strict';

window.WW_MEMORIAL = {
  names: [
    /* ---- Poland ---- */
    'Salvadorek', 'Chada', 'Tomasz Chada', 'Bezczel', 'Pjus',
    'Czesław Niemen', 'Niemen', 'Krzysztof Krawczyk', 'Zbigniew Wodecki', 'Marek Grechuta',
    'Anna Jantar', 'Anna German', 'Ryszard Riedel', 'Tadeusz Nalepa', 'Violetta Villas',
    'Jerzy Połomski', 'Irena Jarocka', 'Krzysztof Klenczon', 'Mieczysław Fogg', 'Andrzej Zaucha',
    'Jacek Kaczmarski', 'Przemysław Gintrowski', 'Grzegorz Ciechowski', 'Ewa Demarczyk',
    'Wojciech Młynarski', 'Robert Brylewski', 'Tomasz Stańko', 'Krzysztof Komeda',
    'Marek Jackowski', 'Kora Jackowska', 'Olga Jackowska', 'Romuald Lipko',
    'Stanisław Soyka', 'Stanisław Sojka', 'Felicjan Andrzejczak',

    /* ---- Hip-hop and R&B ---- */
    '2Pac', 'Tupac', 'Tupac Shakur', 'Makaveli',
    'The Notorious B.I.G.', 'Notorious B.I.G.', 'Biggie Smalls',
    'Juice WRLD', 'XXXTENTACION', 'Lil Peep', 'Mac Miller', 'Pop Smoke', 'Nipsey Hussle', 'DMX',
    'Takeoff', 'King Von', 'Young Dolph', 'PnB Rock', 'Drakeo the Ruler', 'Lil Keed', 'Lil Snupe',
    'Rich Homie Quan', 'Fredo Santana', 'Speaker Knockerz', 'Bankroll Fresh', 'Mo3',
    'Big L', 'Big Pun', 'Eazy-E', 'Nate Dogg', 'Coolio', 'Heavy D', "Ol' Dirty Bastard", 'MF DOOM',
    'Pimp C', 'DJ Screw', 'Big Pokey', 'Gangsta Boo', 'J Dilla', 'Shock G', 'Biz Markie', 'Phife Dawg',
    'Fatman Scoop', 'Aaliyah', 'Static Major', 'Left Eye', 'Lisa Left Eye Lopes', "D'Angelo",

    /* ---- Pop, soul, jazz ---- */
    'Michael Jackson', 'Prince', 'Whitney Houston', 'Amy Winehouse', 'George Michael', 'Avicii',
    'Liam Payne', 'Aaron Carter', 'Lisa Marie Presley', 'Olivia Newton-John', 'Irene Cara',
    'Aretha Franklin', 'Tina Turner', 'Donna Summer', 'Etta James', 'Natalie Cole', 'Roberta Flack',
    'Marvin Gaye', 'James Brown', 'Ray Charles', 'Luther Vandross', 'Barry White', 'Bill Withers',
    'Otis Redding', 'Sam Cooke', 'Maurice White', 'Tito Jackson', 'Quincy Jones',
    'Frank Sinatra', 'Tony Bennett', 'Nat King Cole', 'Louis Armstrong', 'Ella Fitzgerald',
    'Billie Holiday', 'Nina Simone', 'Miles Davis', 'John Coltrane', 'Harry Belafonte',
    'Charles Aznavour', 'Édith Piaf', 'Dalida', 'Françoise Hardy', 'Marianne Faithfull',
    'Selena Quintanilla', 'Juan Gabriel', 'Celia Cruz', 'Luciano Pavarotti',
    'Ennio Morricone', 'Vangelis', 'Ryuichi Sakamoto', 'Robert Miles',

    /* ---- Rock, metal, country ---- */
    'Elvis Presley', 'John Lennon', 'George Harrison', 'David Bowie', 'Freddie Mercury',
    'Jimi Hendrix', 'Janis Joplin', 'Jim Morrison', 'Bob Marley', 'Kurt Cobain',
    'Chester Bennington', 'Chris Cornell', 'Scott Weiland', 'Layne Staley', 'Mark Lanegan',
    'Taylor Hawkins', 'Keith Flint', "Dolores O'Riordan", "Sinéad O'Connor", 'Shane MacGowan',
    'Ozzy Osbourne', 'Lemmy Kilmister', 'Ronnie James Dio', 'Dimebag Darrell', 'Cliff Burton',
    'Chuck Schuldiner', 'Peter Steele', 'Joey Jordison', 'Alexi Laiho',
    'Tom Petty', 'Leonard Cohen', 'Lou Reed', 'Jeff Buckley', 'Elliott Smith', 'Mark Hollis',
    'Chuck Berry', 'Little Richard', 'Buddy Holly', 'Ritchie Valens', 'Roy Orbison', 'Jerry Lee Lewis',
    'B.B. King', 'Stevie Ray Vaughan', 'Jeff Beck', 'David Crosby', 'Glenn Frey', 'Joe Cocker',
    'Meat Loaf', 'Ric Ocasek', 'Eddie Money', 'Brian Wilson', 'Ronnie Spector', 'Jimmy Buffett',
    'Johnny Cash', 'Kenny Rogers', 'John Prine', 'Charley Pride', 'Loretta Lynn', 'Naomi Judd',
    'Toby Keith', 'Kris Kristofferson',
  ],

  // A name other artists carry too: it counts only with one of these songs, or when
  // the page's channel carries one of these names.
  shared: [
    { name: 'Salvador', songs: ['YABADABADOO'], channels: ['Salvadorek'] },
  ],
};

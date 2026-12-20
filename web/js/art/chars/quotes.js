// YaY – character lines. Every line is "English|Svenska". Personal lines are mixed with tone-based pools.
// Events: greet, win, lose, yatzy, goodRoll, badRoll, taunt, scratch, boss
// SPDX-License-Identifier: GPL-3.0-or-later

const POOL = {
  kind: {
    greet: ['Oh, how lovely to have company!|Åh, vad trevligt med sällskap!', 'Shall we have a nice little game?|Ska vi ta en trevlig liten match?'],
    win: ['Well played, dear – it was close!|Bra spelat, kära du – det var jämnt!', 'Luck was on my side today.|Turen var på min sida i dag.'],
    lose: ['Congratulations! You earned it.|Grattis! Det var välförtjänt.', 'Oh well, there\'s always a rematch.|Äsch, det blir alltid en returmatch.'],
    yatzy: ['Goodness me, a Yatzy!|Herregud, en Yatzy!', 'Five of a kind! I could cry!|Fem lika! Jag kan gråta!'],
    goodRoll: ['Ooh, that\'s a nice one.|Oj, det där var fint.', 'Now we\'re cooking!|Nu börjar det likna något!', 'Just what I needed.|Precis vad jag behövde.'],
    badRoll: ['Oh dear, oh dear.|Kära nån då.', 'Well, that didn\'t go to plan.|Det där gick inte riktigt som tänkt.', 'The dice are a bit grumpy today.|Tärningarna är lite sura i dag.'],
    taunt: ['Take your time, dear.|Ta den tid du behöver, kära du.', 'Careful now…|Försiktigt nu…'],
    scratch: ['I\'ll just cross that one out.|Jag stryker bara den där.', 'Sometimes you have to sacrifice.|Ibland får man offra något.', 'A zero, but a tidy zero.|En nolla, men en prydlig nolla.'],
  },
  grumpy: {
    greet: ['Hmph. Let\'s get this over with.|Hmpf. Vi kör väl då.', 'Sit down. Roll. Don\'t chat.|Sätt dig. Slå. Prata inte.'],
    win: ['As expected.|Som väntat.', 'Experience beats luck. Every time.|Erfarenhet slår tur. Varje gång.'],
    lose: ['Pure luck. Pure, dumb luck.|Ren tur. Ren, dum tur.', 'Rigged dice, I tell you.|Fixade tärningar, säger jag ju.'],
    yatzy: ['Finally! About time!|Äntligen! Det var på tiden!', 'Hah! Did you see that?|Ha! Såg du det där?'],
    goodRoll: ['Not bad. Not bad at all.|Inte illa. Inte illa alls.', 'Now that\'s more like it.|Nu snackar vi.', 'Hm. Acceptable.|Hm. Godkänt.'],
    badRoll: ['Typical.|Typiskt.', 'Who made these dice?!|Vem har tillverkat de här tärningarna?!', 'Bah!|Bah!'],
    taunt: ['Are you going to roll or knit?|Ska du slå eller sticka?', 'I\'ve seen snails play faster.|Jag har sett sniglar spela snabbare.'],
    scratch: ['Fine. Zero. Happy now?|Okej. Noll. Nöjd nu?', 'That box was useless anyway.|Den rutan var värdelös ändå.', 'Strategic sacrifice. Obviously.|Strategiskt offer. Självklart.'],
  },
  cool: {
    greet: ['Hey. Let\'s keep it smooth.|Tjena. Vi tar det lugnt.', 'Ready when you are.|Kör när du är redo.'],
    win: ['Smooth as always.|Smidigt som vanligt.', 'GG. Better luck next time.|GG. Bättre lycka nästa gång.'],
    lose: ['Respect. You earned it.|Respekt. Den var din.', 'Fair game. Nice moves.|Rättvist. Snygga drag.'],
    yatzy: ['Boom. Five of a kind.|Boom. Fem lika.', 'That\'s how it\'s done.|Så ska det se ut.'],
    goodRoll: ['Nice.|Snyggt.', 'Right on.|Helt rätt.', 'That\'ll work.|Den duger.'],
    badRoll: ['Eh, it happens.|Äsch, sånt händer.', 'No stress.|Ingen stress.', 'Just a warm-up roll.|Bara ett uppvärmningsslag.'],
    taunt: ['Feeling the pressure?|Känner du pressen?', 'Tick-tock.|Tick-tack.'],
    scratch: ['Zero it is. All part of the plan.|Det får bli noll. Allt enligt plan.', 'Clean slate.|Rent bord.', 'Gotta let that one go.|Den får jag släppa.'],
  },
  posh: {
    greet: ['Charmed, I\'m sure. Shall we?|Mycket angenämt. Ska vi?', 'A pleasure to make your acquaintance.|Ett nöje att göra er bekantskap.'],
    win: ['Elementary, really.|Elementärt, faktiskt.', 'One does try to be gracious in victory.|Man försöker vara ödmjuk i segern.'],
    lose: ['How… unexpected. Well done.|Hur… oväntat. Väl spelat.', 'I shall have words with my dice.|Jag ska ta ett allvarligt samtal med mina tärningar.'],
    yatzy: ['Ah. Perfection.|Ah. Perfektion.', 'Five of a kind, naturally.|Fem lika, givetvis.'],
    goodRoll: ['Splendid.|Utmärkt.', 'Quite satisfactory.|Högst tillfredsställande.', 'Delightful.|Förtjusande.'],
    badRoll: ['How vulgar.|Så vulgärt.', 'That roll never happened.|Det slaget har aldrig ägt rum.', 'Most unfortunate.|Högst olyckligt.'],
    taunt: ['Do take your time. I have all evening.|Ta god tid på er. Jag har hela kvällen.', 'An interesting choice…|Ett intressant val…'],
    scratch: ['A calculated sacrifice.|Ett kalkylerat offer.', 'One must occasionally let things go.|Ibland måste man släppa taget.', 'Strike it. With elegance.|Stryk den. Med elegans.'],
  },
  wild: {
    greet: ['Let\'s gooo! Dice time!|Nu kör vi! Tärningsdags!', 'Hope you brought your A-game!|Hoppas du tagit med din bästa form!'],
    win: ['WOOO! Who\'s the champ?!|WOHOO! Vem är mästaren?!', 'Too easy! Again!|För lätt! En gång till!'],
    lose: ['Noooo! Rematch, right now!|Neeej! Revansch, direkt!', 'Okay, okay, you got me.|Okej, okej, du tog mig.'],
    yatzy: ['YATZY!! Are you seeing this?!|YATZY!! Ser du det här?!', 'Five! Five! FIVE!|Fem! Fem! FEM!'],
    goodRoll: ['Yes! Yes! Yes!|Ja! Ja! Ja!', 'Oh, that\'s spicy!|Oj, det där var hett!', 'Look at those beauties!|Kolla in de där skönheterna!'],
    badRoll: ['Ugh, seriously?!|Usch, på riktigt?!', 'The dice hate me!|Tärningarna hatar mig!', 'Nope. Nope nope nope.|Nej. Nej nej nej.'],
    taunt: ['Is that all you\'ve got?|Är det allt du har?', 'Come ooon, roll already!|Kom igen då, slå nu!'],
    scratch: ['Zero! Living dangerously!|Noll! Jag lever farligt!', 'Who needs points anyway?|Vem behöver poäng ändå?', 'Bye-bye, little box!|Hejdå, lilla ruta!'],
  },
};

// personal lines (mixed with the tone pool; personal lines get extra weight)
const P = {
  greta: {
    greet: ['Come in, come in! There are cinnamon buns on the table.|Kom in, kom in! Det står kanelbullar på bordet.', 'My grandson taught me this game. Now he won\'t play me any more.|Mitt barnbarn lärde mig spelet. Nu vill han inte spela mot mig längre.'],
    win: ['Grandma still has it!|Mormor har det fortfarande i sig!'],
    lose: ['Oh, you clever thing! Have another bun.|Åh, så duktig du är! Ta en bulle till.'],
    yatzy: ['Five of a kind! Just like my knitting – no dropped stitches!|Fem lika! Precis som min stickning – inga tappade maskor!'],
    taunt: ['I\'ve been rolling dice since before your parents met.|Jag har slagit tärning sedan innan dina föräldrar träffades.'],
  },
  bosse: {
    greet: ['The grill can wait. Let\'s roll.|Grillen får vänta. Nu slår vi.', 'You look like a "small straight" kind of person.|Du ser ut som en "liten stege"-typ.'],
    win: ['Like a perfectly grilled steak. Medium rare victory.|Som en perfekt grillad biff. Medium rare-seger.'],
    lose: ['I\'m going to go and stare at my grill for a while.|Jag ska gå och stirra på min grill en stund.'],
    yatzy: ['Five sizzling sausages in a row!|Fem fräsande korvar på rad!'],
    taunt: ['Slow as charcoal on a wet Sunday.|Långsam som grillkol en blöt söndag.'],
  },
  lisa: {
    greet: ['Hi! I\'ve already calculated my odds. They\'re good.|Hej! Jag har redan räknat ut mina odds. De är bra.', 'Ready? I brought a pencil and a theory.|Redo? Jag har med mig en penna och en teori.'],
    win: ['The math never lies!|Matematiken ljuger aldrig!'],
    lose: ['Statistically, that was very unlikely. Well done!|Statistiskt sett var det där väldigt osannolikt. Bra jobbat!'],
    yatzy: ['A one in 1,296 chance! Well… roughly.|En chans på 1 296! Ungefär i alla fall.'],
    taunt: ['Fun fact: you have a 4.6 percent chance here.|Kul fakta: du har 4,6 procents chans här.'],
  },
  kofi: {
    greet: ['Welcome to game night! House rules apply.|Välkommen till spelkväll! Husets regler gäller.', 'Snacks are on the left, glory is on the right.|Snacks till vänster, ära till höger.'],
    win: ['Another one for the scoreboard on my fridge.|En till på resultattavlan på mitt kylskåp.'],
    lose: ['Good game! I\'ll add you to the hall of fame.|Bra match! Jag skriver in dig i hall of fame.'],
    yatzy: ['That one\'s going in the group chat!|Den där hamnar i gruppchatten!'],
    taunt: ['Rule 7, subsection B: no stalling.|Regel 7, stycke B: ingen förhalning.'],
  },
  antoine: {
    greet: ['Bonjour! Your coffee is ready. Your defeat is brewing.|Bonjour! Ditt kaffe är klart. Din förlust håller på att bryggas.', 'Ah, a new opponent. How… rustic.|Ah, en ny motståndare. Så… lantligt.'],
    win: ['Magnifique! Like a perfect crema.|Magnifique! Som en perfekt crema.'],
    lose: ['Sacrebleu! The milk has curdled…|Sacrebleu! Mjölken har skurit sig…'],
    yatzy: ['Ooh là là! Cinq! Five!|Ooh là là! Cinq! Fem!'],
    taunt: ['You roll like instant coffee.|Du slår som snabbkaffe.'],
  },
  fatima: {
    greet: ['I\'ve modelled this game 10,000 times. Let\'s see the real thing.|Jag har simulerat det här spelet 10 000 gånger. Nu kör vi på riktigt.', 'Hello! Ready to generate some data?|Hej! Redo att generera lite data?'],
    win: ['Exactly as the model predicted.|Precis som modellen förutsade.'],
    lose: ['Interesting. You\'re an outlier.|Intressant. Du är en avvikare.'],
    yatzy: ['Statistically significant!|Statistiskt signifikant!'],
    taunt: ['Your strategy has high variance.|Din strategi har hög varians.'],
  },
  sven: {
    greet: ['Hej hej! Fika first, then dice?|Hej hej! Fika först, sen tärning?', 'Fresh out of the oven – and ready to win.|Nygräddad – och redo att vinna.'],
    win: ['Sweet as a cardamom bun!|Söt som en kardemummabulle!'],
    lose: ['Well, that\'s my dough flattened.|Nåja, där blev min deg platt.'],
    yatzy: ['Five buns from one batch!|Fem bullar från samma plåt!'],
    taunt: ['You\'re rising slower than my sourdough.|Du jäser långsammare än min surdeg.'],
  },
  mei: {
    greet: ['Starting the timer. Any percent, let\'s go!|Startar timern. Any percent, kör!', 'New personal best incoming!|Nytt personbästa på ingång!'],
    win: ['World record pace!|Världsrekordtakt!'],
    lose: ['Reset! I\'m resetting!|Reset! Jag börjar om!'],
    yatzy: ['Frame-perfect Yatzy!|Bildrutsperfekt Yatzy!'],
    taunt: ['You\'re costing me splits here.|Du kostar mig mellantider nu.'],
  },
  gunnar: {
    greet: ['Welcome to my garden. Mind the tulips.|Välkommen till min trädgård. Akta tulpanerna.', 'The roses say you look nervous.|Rosorna säger att du ser nervös ut.'],
    win: ['Patience grows the finest roses.|Tålamod ger de vackraste rosorna.'],
    lose: ['Even old oaks bend in the wind.|Även gamla ekar böjer sig för vinden.'],
    yatzy: ['A full bloom! Five of a kind!|Full blom! Fem lika!'],
    taunt: ['Slow and steady waters the garden.|Sakta men säkert vattnar man trädgården.'],
  },
  aiko: {
    greet: ['Breathe. Focus. Roll.|Andas. Fokusera. Slå.', 'Welcome. Let us play with a calm mind.|Välkommen. Låt oss spela med ett lugnt sinne.'],
    win: ['Balance has been restored.|Balansen är återställd.'],
    lose: ['A branch must sometimes be pruned.|Ibland måste en gren beskäras.'],
    yatzy: ['Perfect harmony.|Perfekt harmoni.'],
    taunt: ['Haste is the enemy of the bonsai.|Brådska är bonsaiträdets fiende.'],
  },
  olu: {
    greet: ['Welcome, friend. Stay calm – the bees are watching.|Välkommen, vän. Håll dig lugn – bina tittar.', 'Sweet day for a game, isn\'t it?|En söt dag för ett parti, eller hur?'],
    win: ['Sweet as fresh honey.|Söt som färsk honung.'],
    lose: ['Even the queen bee loses a battle now and then.|Även bidrottningen förlorar ett slag ibland.'],
    yatzy: ['Buzz buzz! Five of a kind!|Surr surr! Fem lika!'],
    taunt: ['Careful, you\'re poking the hive.|Försiktigt, du petar i bikupan.'],
  },
  astrid: {
    greet: ['Glad midsommar! Or whatever day it is!|Glad midsommar! Eller vilken dag det nu är!', 'Let\'s dance – I mean, play!|Nu dansar vi – jag menar spelar!'],
    win: ['Small frogs, small frogs, I win!|Små grodorna, små grodorna, jag vinner!'],
    lose: ['Oh no! I\'ll pick seven flowers and wish for a rematch.|Åh nej! Jag plockar sju blommor och önskar mig en returmatch.'],
    yatzy: ['Five! That calls for a herring!|Fem! Det kräver en sill!'],
    taunt: ['You\'re slower than the maypole going up!|Du är långsammare än när midsommarstången ska resas!'],
  },
  jack: {
    greet: ['Howdy, partner. Saddle up.|Tjenare, partner. Sitt upp.', 'I\'ve faced angrier bulls than you.|Jag har mött argare tjurar än dig.'],
    win: ['Yeehaw! Eight seconds and done!|Yeehaw! Åtta sekunder och klart!'],
    lose: ['Well, I\'ll be. Thrown off the bull.|Ser man på. Avkastad från tjuren.'],
    yatzy: ['Five aces in the corral!|Fem ess i inhägnaden!'],
    taunt: ['You fidget like a rookie at the rodeo.|Du skruvar på dig som en nybörjare på rodeon.'],
  },
  rosa: {
    greet: ['What\'ll it be? Shaken or stirred – the dice, I mean.|Vad får det vara? Skakad eller rörd – tärningarna alltså.', 'Pull up a stool. Last orders for your dignity.|Ta en barstol. Sista beställningen för din värdighet.'],
    win: ['Closing time, sweetheart!|Stängningsdags, raring!'],
    lose: ['This round\'s on me. Don\'t get used to it.|Den här rundan bjuder jag på. Vänj dig inte.'],
    yatzy: ['Five of a kind, with a salted rim!|Fem lika, med saltkant!'],
    taunt: ['Shake it like you mean it!|Skaka som om du menade det!'],
  },
  bjorn: {
    greet: ['ARE YOU READY TO ROLL?!|ÄR NI REDO ATT SLÅ?!', 'Let\'s make some noise!|Nu blir det oväsen!'],
    win: ['Encore! ENCORE!|Extranummer! EXTRANUMMER!'],
    lose: ['My drumsticks are crying.|Mina trumpinnar gråter.'],
    yatzy: ['DOUBLE BASS DRUM YATZY!|DUBBELPEDAL-YATZY!'],
    taunt: ['Play faster! Two hundred BPM!|Spela snabbare! Tvåhundra BPM!'],
  },
  zoe: {
    greet: ['Your score sheet better balance.|Ditt protokoll bör gå jämnt ut.', 'Let\'s mosh. Politely.|Nu moshar vi. Artigt.'],
    win: ['Audit complete. You owe me points.|Revisionen klar. Du är skyldig mig poäng.'],
    lose: ['Ugh. I\'m filing a complaint.|Usch. Jag lämnar in ett klagomål.'],
    yatzy: ['Five of a kind – fully deductible!|Fem lika – helt avdragsgillt!'],
    taunt: ['Your sums look suspicious.|Dina summor ser misstänkta ut.'],
  },
  charles: {
    greet: ['Whitmore. Charles Whitmore. Shall we play?|Whitmore. Charles Whitmore. Ska vi spela?', 'I never cheat. I merely… observe.|Jag fuskar aldrig. Jag bara… observerar.'],
    win: ['Mission accomplished.|Uppdraget slutfört.'],
    lose: ['My cover is blown.|Min täckmantel är avslöjad.'],
    yatzy: ['Shaken, not stirred. Five of a kind.|Skakad, inte rörd. Fem lika.'],
    taunt: ['I know exactly what you\'re planning.|Jag vet precis vad du planerar.'],
  },
  nadia: {
    greet: ['I have already seen how this ends.|Jag har redan sett hur det här slutar.', 'Your opening move will tell me everything.|Ditt öppningsdrag avslöjar allt.'],
    win: ['Checkmate. Well – Yatzy-mate.|Schack matt. Eller – Yatzy matt.'],
    lose: ['I did not see that coming. Impressive.|Det såg jag inte komma. Imponerande.'],
    yatzy: ['As foreseen.|Precis som förutsett.'],
    taunt: ['You are three moves behind.|Du ligger tre drag efter.'],
  },
  marcus: {
    greet: ['Evening. Let\'s find our groove.|God kväll. Vi letar upp rätt groove.', 'Keep it cool, keep it smooth.|Håll det svalt, håll det smidigt.'],
    win: ['And that\'s the final note.|Och där kom slutackordet.'],
    lose: ['You played that solo beautifully.|Det där solot spelade du vackert.'],
    yatzy: ['Five-note chord, baby!|Femtonsackord, baby!'],
    taunt: ['You\'re rushing the tempo.|Du jäktar tempot.'],
  },
  elsa: {
    greet: ['Good evening, darling. Request a song?|God kväll, älskling. Önskar du en låt?', 'Every game needs a little music.|Varje parti behöver lite musik.'],
    win: ['Take a bow – oh wait, that\'s me!|Ta en bugning – nej vänta, det är jag!'],
    lose: ['A bittersweet ballad for me tonight.|En bitterljuv ballad för mig i kväll.'],
    yatzy: ['Five of a kind – encore, encore!|Fem lika – dacapo, dacapo!'],
    taunt: ['You\'re a little off-key, darling.|Du sjunger lite falskt, älskling.'],
  },
  kai: {
    greet: ['Yo! Drop the beat… and the dice!|Yo! Släpp beatet… och tärningarna!', 'Welcome to the dice-floor!|Välkommen till tärningsgolvet!'],
    win: ['Mic drop. Dice drop.|Mikrofonen faller. Tärningarna faller.'],
    lose: ['Record scratch… you won?|Skivan hakar upp sig… vann du?'],
    yatzy: ['Five-alike remix, let\'s go!|Fem-lika-remix, kör!'],
    taunt: ['You\'re off beat, my friend.|Du är ur takt, kompis.'],
  },
  jasmine: {
    greet: ['Let\'s battle! On the table this time.|Nu battlar vi! På bordet den här gången.', 'Five, six, seven, eight – roll!|Fem, sex, sju, åtta – slå!'],
    win: ['And… pose! Victory!|Och… posera! Seger!'],
    lose: ['You\'ve got moves. I respect that.|Du har moves. Det respekterar jag.'],
    yatzy: ['That\'s a five-dice split, baby!|Det där är en femtärnings-split, baby!'],
    taunt: ['Is that your freestyle?|Är det där din freestyle?'],
  },
  leo: {
    greet: ['Hey followers – look who I\'m playing!|Hej följare – kolla vem jag spelar mot!', 'Smile! You\'re on my story.|Le! Du är med i min story.'],
    win: ['#winning #yatzylife #blessed|#vinnare #yatzylivet #välsignad'],
    lose: ['Delete that. Delete that now.|Radera det. Radera det nu.'],
    yatzy: ['This is going viral!|Det här blir viralt!'],
    taunt: ['My followers think you\'re slow.|Mina följare tycker att du är långsam.'],
  },
  frida: {
    greet: ['Booting up… ready to play.|Startar upp… redo att spela.', 'Let\'s make this game sound amazing.|Nu gör vi det här partiet till ljuv musik.'],
    win: ['Perfect waveform.|Perfekt vågform.'],
    lose: ['Error 404: victory not found.|Fel 404: seger hittades inte.'],
    yatzy: ['Maximum resonance!|Maximal resonans!'],
    taunt: ['Your rhythm is out of sync.|Din rytm är osynkad.'],
  },
  carlos: {
    greet: ['Welcome aboard! Captain Carlos at your service.|Välkommen ombord! Kapten Carlos till er tjänst.', 'Fair winds and lucky dice, amigo!|Medvind och tur med tärningarna, amigo!'],
    win: ['Full steam ahead to victory!|Full fart mot segern!'],
    lose: ['Man overboard… and it\'s me.|Man överbord… och det är jag.'],
    yatzy: ['Land ahoy! Five of a kind!|Land i sikte! Fem lika!'],
    taunt: ['The tide waits for no one, amigo.|Tidvattnet väntar inte på någon, amigo.'],
  },
  amara: {
    greet: ['Good to meet you. Let\'s build something great.|Trevligt att träffas. Nu bygger vi något stort.', 'Every great game starts with a solid foundation.|Varje bra parti börjar med en stabil grund.'],
    win: ['Structurally flawless.|Konstruktionsmässigt felfritt.'],
    lose: ['Back to the drawing board.|Tillbaka till ritbordet.'],
    yatzy: ['Five pillars, perfectly aligned!|Fem pelare, perfekt i linje!'],
    taunt: ['Your plan has a few cracks.|Din plan har några sprickor.'],
  },
  hans: {
    greet: ['Open wide – I mean, let\'s play.|Gapa stort – jag menar, nu spelar vi.', 'Did you floss today?|Har du använt tandtråd i dag?'],
    win: ['Painless. For me.|Smärtfritt. För mig.'],
    lose: ['That stings worse than a root canal.|Det där svider värre än en rotfyllning.'],
    yatzy: ['Five perfect molars!|Fem perfekta kindtänder!'],
    taunt: ['This will only hurt a little.|Det här gör bara lite ont.'],
  },
  sofia: {
    greet: ['Hey! Surf\'s up, dice are out!|Hej! Vågorna är på, tärningarna är framme!', 'Let\'s ride this wave!|Nu rider vi den här vågen!'],
    win: ['Totally gnarly victory!|Helt grym seger!'],
    lose: ['Wiped out! Nice one though.|Ramlade av brädan! Snyggt av dig dock.'],
    yatzy: ['Barrel wave! Five of a kind!|Perfekt tub! Fem lika!'],
    taunt: ['Paddle faster!|Paddla snabbare!'],
  },
  vincent: {
    greet: ['Sit. We\'re gonna play a nice, friendly game.|Sätt dig. Vi ska spela ett trevligt, vänskapligt parti.', 'I like you. Don\'t make me stop liking you.|Jag gillar dig. Få mig inte att sluta gilla dig.'],
    win: ['The house always wins. I am the house.|Huset vinner alltid. Jag är huset.'],
    lose: ['Nobody beats Vinnie… nobody.|Ingen slår Vinnie… ingen.'],
    yatzy: ['Jackpot, capisce?|Jackpot, capisce?'],
    taunt: ['Tick-tock. My patience costs extra.|Tick-tack. Mitt tålamod kostar extra.'],
  },
  li: {
    greet: ['At last, someone brave enough to sit down.|Äntligen någon modig nog att sätta sig.', 'Let us see what fate has prepared.|Låt oss se vad ödet har förberett.'],
    win: ['Like mahjong – but with fewer tiles.|Som mahjong – fast med färre brickor.'],
    lose: ['Hmm. You have studied well.|Hmm. Du har studerat väl.'],
    yatzy: ['A pure hand!|En ren hand!'],
    taunt: ['Your hesitation speaks volumes.|Din tvekan säger mer än tusen ord.'],
  },
  elias: {
    greet: ['Place your bets. The table is open.|Placera era insatser. Bordet är öppet.', 'Welcome to the table. No dice up sleeves, please.|Välkommen till bordet. Inga tärningar i ärmen, tack.'],
    win: ['The house collects.|Huset kasserar in.'],
    lose: ['The table pays the winner.|Bordet betalar vinnaren.'],
    yatzy: ['Five of a kind. Pay the table!|Fem lika. Bordet betalar!'],
    taunt: ['Rien ne va plus – no more stalling.|Rien ne va plus – ingen mer tvekan.'],
  },
  ruby: {
    greet: ['Darling! Have you met my diamonds?|Älskling! Har du träffat mina diamanter?', 'Ding ding ding! Let\'s play!|Pling pling pling! Nu spelar vi!'],
    win: ['Jackpot! Ring the bells!|Jackpot! Ring i klockorna!'],
    lose: ['Oh well, I\'ll buy another casino.|Nåja, jag köper ett nytt kasino.'],
    yatzy: ['Three cherries – no, FIVE!|Tre körsbär – nej, FEM!'],
    taunt: ['Pull the lever already, sugar!|Dra i spaken nu, sötnos!'],
  },
  baroness: {
    boss: ['You dare enter my café? How quaint.|Vågar du stiga in på mitt kafé? Så charmigt.', 'Kneel – or at least roll properly.|Knäböj – eller slå åtminstone ordentligt.'],
    greet: ['I collect dice. And opponents.|Jag samlar på tärningar. Och motståndare.', 'Do curtsy before you roll.|Niga gärna innan du slår.'],
    win: ['Another trophy for the museum.|Ännu en trofé till museet.'],
    lose: ['Impossible! Guards! GUARDS!|Omöjligt! Vakter! VAKTER!'],
    yatzy: ['Five of a kind – fit for royalty!|Fem lika – värdigt en kunglighet!'],
    taunt: ['Peasants roll so… slowly.|Bönder slår så… långsamt.'],
  },
  snakeeyes: {
    boss: ['Arr! Ye\'ve sailed into the wrong tavern!|Arr! Du har seglat in på fel krog!', 'Every one I roll is a cannonball for ye!|Varje etta jag slår är en kanonkula mot dig!'],
    greet: ['Hoist the dice, landlubber!|Hissa tärningarna, landkrabba!', 'Snake-eyes never lies.|Ormöga ljuger aldrig.'],
    win: ['Yo-ho-ho, the treasure is mine!|Yo-ho-ho, skatten är min!'],
    lose: ['Blast! Ye\'ve sunk me ship!|Fördömt! Du har sänkt mitt skepp!'],
    yatzy: ['Five of a kind – a full broadside!|Fem lika – en hel bredsida!'],
    taunt: ['Walk the plank or roll the dice!|Gå på plankan eller slå tärningarna!'],
  },
  kingpin: {
    boss: ['Lights up. The Kingpin has arrived.|Tänd ljuset. Kungen har anlänt.', 'This city glows for me. Tonight, so will the dice.|Den här staden lyser för mig. I kväll gör tärningarna det också.'],
    greet: ['Welcome to my club. Nobody leaves a winner.|Välkommen till min klubb. Ingen går härifrån som vinnare.', 'Neon never sleeps. Neither do I.|Neon sover aldrig. Inte jag heller.'],
    win: ['Lights out for you.|Släckt för din del.'],
    lose: ['The power… is flickering…|Strömmen… fladdrar…'],
    yatzy: ['Full voltage! Five of a kind!|Full spänning! Fem lika!'],
    taunt: ['You\'re fading, kid.|Du bleknar, grabben.'],
  },
  yatzimaster: {
    boss: ['For six hundred years I have waited for a worthy challenger.|I sexhundra år har jag väntat på en värdig utmanare.', 'The dice have whispered your name to me.|Tärningarna har viskat ditt namn för mig.'],
    greet: ['Sit, young one. Let the ancient game begin.|Sätt dig, unga vän. Låt det urgamla spelet börja.', 'I invented this game. I also invented losing – for others.|Jag uppfann det här spelet. Jag uppfann även förlusten – för andra.'],
    win: ['As it was written in 1402.|Precis som det skrevs år 1402.'],
    lose: ['At last… a new Grand Yatzimaster!|Äntligen… en ny stor Yatzymästare!'],
    yatzy: ['Behold! The sacred five!|Skåda! De heliga fem!'],
    taunt: ['Even the stars roll faster than you.|Till och med stjärnorna slår snabbare än du.'],
  },
};

const BOSS_GENERIC = ['So, you made it this far. Impressive.|Så, du har tagit dig ända hit. Imponerande.', 'Prepare yourself!|Gör dig redo!'];
const counters = new Map();

/** Pick a line for the character/event. Rotates through options so lines rarely repeat back to back. */
export function pickQuote(info, event, lang = 'en') {
  if (!info) return '';
  const tone = POOL[info.tone] || POOL.kind;
  const own = (P[info.id] && P[info.id][event]) || [];
  let list;
  if (event === 'boss') list = own.length ? own : BOSS_GENERIC;
  else list = [...own, ...own, ...(tone[event] || POOL.kind[event] || [])];
  if (!list.length) list = tone.greet;
  const key = info.id + event;
  const n = (counters.get(key) ?? Math.floor(Math.random() * list.length)) + 1;
  counters.set(key, n);
  const line = list[n % list.length];
  const [en, sv] = line.split('|');
  return lang === 'sv' ? (sv || en) : en;
}

/** All lines (for tests / i18n tooling). */
export function allQuotes(id) { return { personal: P[id] || {}, pools: POOL }; }

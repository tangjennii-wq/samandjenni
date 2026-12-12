// map.js — one interactive NYC map, reused on travel + recommendations.
// Base: Leaflet + CARTO tiles. Layers: colored neighborhoods (NYT-inspired),
// MTA subway lines + stations, and our own place pins. Data is loaded from a
// CDN at runtime; every extra layer degrades gracefully if its source fails,
// so the base map + pins always render.
(function () {
  var el = document.getElementById('sjmap');
  if (!el) return;

  // ---- our places ----------------------------------------------------------
  // cat: venue | hotel | eat | do
  var PLACES = [
    { n: 'The Pierre',            cat: 'venue', lat: 40.76476, lng: -73.97197, note: 'Saturday · the wedding (and a place to stay)', url: 'https://www.google.com/maps/search/?api=1&query=The+Pierre+Hotel+2+E+61st+St+New+York' },
    { n: 'Chinese Tuxedo',        cat: 'venue', ev: 'friday', lat: 40.71467, lng: -73.99772, note: 'Friday · the welcome party', url: 'https://www.google.com/maps/search/?api=1&query=Chinese+Tuxedo+5+Doyers+St+New+York' },
    { n: 'Lotte New York Palace', cat: 'hotel', hood: 'Midtown', lat: 40.75802, lng: -73.97573, note: 'Biggest rooms · ~15 min to the Pierre', url: 'https://www.lottenypalace.com/wedding-stories/tang--shleifer-wedding' },
    { n: 'Thompson Central Park', cat: 'hotel', hood: 'Central Park South', lat: 40.76428, lng: -73.97869, note: 'Modern · steps from the park', url: 'https://www.hyatt.com/events/en-US/group-booking/LGATP/G-3TSW' },
    { n: 'Le Méridien, Central Park', cat: 'hotel', hood: 'Midtown', lat: 40.76447, lng: -73.97815, note: 'Friendly price · ~12 min walk to the Pierre', url: 'https://www.marriott.com/event-reservations/reservation-link.mi?id=1780579014068&key=GRP&app=resvlink' },
    { n: 'The Mercer Hotel', cat: 'stay', hood: 'SoHo', lat: 40.72469, lng: -74.00113, note: 'SoHo · $$$$ · discreet loft-style rooms above The Mercer Kitchen', url: 'https://www.google.com/maps/search/?api=1&query=The%20Mercer%20Hotel%20SoHo%20New%20York' },
    { n: 'citizenM Bowery', cat: 'stay', hood: 'Bowery', lat: 40.72180, lng: -73.99330, note: 'Bowery · $ · sleek and compact, an easy downtown base', url: 'https://www.google.com/maps/search/?api=1&query=citizenM%20Bowery%20Bowery%20New%20York' },
    { n: 'Walker Hotel Tribeca', cat: 'stay', hood: 'Tribeca', lat: 40.71770, lng: -74.00230, note: 'Tribeca · $$ · cozy boutique on cobblestoned blocks', url: 'https://www.google.com/maps/search/?api=1&query=Walker%20Hotel%20Tribeca%20Tribeca%20New%20York' },
    { n: 'Warren Street Hotel', cat: 'stay', hood: 'Tribeca', lat: 40.71550, lng: -74.00970, note: 'Tribeca · $$$ · Firmdale\'s Tribeca one, two Michelin Keys', url: 'https://www.google.com/maps/search/?api=1&query=Warren%20Street%20Hotel%20Tribeca%20New%20York' },
    { n: 'Nine Orchard', cat: 'stay', hood: 'Lower East Side', lat: 40.71469, lng: -73.99208, note: 'Lower East Side · $$$ · a 1912 bank turned arty-luxe. The design pick', url: 'https://www.google.com/maps/search/?api=1&query=Nine%20Orchard%20Lower%20East%20Side%20New%20York' },
    { n: 'Ace Hotel New York', cat: 'stay', hood: 'NoMad', lat: 40.74540, lng: -73.98790, note: 'NoMad · $$ · the original design-hotel lobby scene', url: 'https://www.google.com/maps/search/?api=1&query=Ace%20Hotel%20New%20York%20NoMad%20New%20York' },
    { n: 'The Greenwich Hotel', cat: 'stay', hood: 'Tribeca', lat: 40.71920, lng: -74.01030, note: 'Tribeca · $$$$ · De Niro\'s. The Shibui Spa is unreal', url: 'https://www.google.com/maps/search/?api=1&query=The%20Greenwich%20Hotel%20Tribeca%20New%20York' },
    { n: 'The Roxy Hotel', cat: 'stay', hood: 'Tribeca', lat: 40.71800, lng: -74.00440, note: 'Tribeca · $$$ · jazz club, cinema and a great lobby bar', url: 'https://www.google.com/maps/search/?api=1&query=The%20Roxy%20Hotel%20Tribeca%20New%20York' },
    { n: 'JW Marriott Essex House', cat: 'stay', hood: 'Central Park South', lat: 40.76618, lng: -73.97852, note: 'Central Park South · $$$ · grand, and steps from the wedding', url: 'https://www.google.com/maps/search/?api=1&query=JW%20Marriott%20Essex%20House%20Central%20Park%20South%20New%20York' },
    { n: 'Wythe Hotel', cat: 'stay', hood: 'Williamsburg', lat: 40.72110, lng: -73.95750, note: 'Williamsburg · $$$ · factory conversion, best skyline views in the city', url: 'https://www.google.com/maps/search/?api=1&query=Wythe%20Hotel%20Williamsburg%20Brooklyn' },
    { n: 'The William Vale', cat: 'stay', hood: 'Williamsburg', lat: 40.72170, lng: -73.95720, note: 'Williamsburg · $$$ · rooftop pool and huge views', url: 'https://www.google.com/maps/search/?api=1&query=The%20William%20Vale%20Williamsburg%20Brooklyn' },
    { n: 'The Hoxton, Williamsburg', cat: 'stay', hood: 'Williamsburg', lat: 40.72050, lng: -73.95790, note: 'Williamsburg · $$ · hip lobby, good restaurants, easy Brooklyn cool', url: 'https://www.google.com/maps/search/?api=1&query=The%20Hoxton%2C%20Williamsburg%20Williamsburg%20Brooklyn' },
    { n: 'Ace Hotel Brooklyn', cat: 'stay', hood: 'Downtown Brooklyn', lat: 40.68850, lng: -73.98270, note: 'Downtown Brooklyn · $$ · sleek, and a quick ride back over the bridge', url: 'https://www.google.com/maps/search/?api=1&query=Ace%20Hotel%20Brooklyn%20Downtown%20Brooklyn%20Brooklyn' },
    { n: 'Atomix', cat: 'eat', area: 'NoMad', boro: 'manhattan', fav: true, lat: 40.74440, lng: -73.98295, note: 'NoMad · Jenni\'s #1 on Beli — Korean tasting menu, tough res.', url: 'https://www.google.com/maps/search/?api=1&query=Atomix%20NoMad%20New%20York' },
    { n: 'Torrisi', cat: 'eat', area: 'Downtown', boro: 'manhattan', fav: true, lat: 40.72415, lng: -73.99540, note: 'Nolita · Sam\'s #1 on Beli — best Italian, vibey.', url: 'https://www.google.com/maps/search/?api=1&query=Torrisi%20Nolita%20New%20York' },
    { n: 'Estela', cat: 'eat', area: 'Downtown', boro: 'manhattan', fav: true, lat: 40.72468, lng: -73.99476, note: 'Nolita · Our date night spot.', url: 'https://www.google.com/maps/search/?api=1&query=Estela%20Nolita%20New%20York' },
    { n: 'Carbone', img: 'https://aybkcrmbdvuxenljqkab.supabase.co/storage/v1/object/public/site/recs/carbone.jpg', cat: 'eat', area: 'Greenwich', boro: 'manhattan', fav: true, lat: 40.72791, lng: -74.00019, note: 'Greenwich Village · Sceney, old-school-ish. Get the Caesar.', url: 'https://www.google.com/maps/search/?api=1&query=Carbone%20Greenwich%20Village%20New%20York' },
    { n: 'Semma', cat: 'eat', area: 'West Village', boro: 'manhattan', fav: false, lat: 40.73603, lng: -74.00052, note: 'West Village · South Indian, fun area.', url: 'https://www.google.com/maps/search/?api=1&query=Semma%20West%20Village%20New%20York' },
    { n: 'Cote', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.74129, lng: -73.99127, note: 'Flatiron · Sceney Korean steakhouse.', url: 'https://www.google.com/maps/search/?api=1&query=Cote%20Flatiron%20New%20York' },
    { n: 'Shmoné', cat: 'eat', area: 'Greenwich', boro: 'manhattan', fav: false, lat: 40.73328, lng: -73.99862, note: 'Greenwich Village · Israeli, big fun energy.', url: 'https://www.google.com/maps/search/?api=1&query=Shmon%C3%A9%20Greenwich%20Village%20New%20York' },
    { n: 'Oiji Mi', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: true, lat: 40.73938, lng: -73.99191, note: 'Flatiron · LA-vibey modern Korean.', url: 'https://www.google.com/maps/search/?api=1&query=Oiji%20Mi%20Flatiron%20New%20York' },
    { n: 'Claud', cat: 'eat', area: 'East Village', boro: 'manhattan', fav: false, lat: 40.73087, lng: -73.98956, note: 'East Village · Sister to Penny. Small, seasonal, always good.', url: 'https://www.google.com/maps/search/?api=1&query=Claud%20East%20Village%20New%20York' },
    { n: 'Rezdora', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73910, lng: -73.98943, note: 'Flatiron · Great pasta, great vibe.', url: 'https://www.google.com/maps/search/?api=1&query=Rezdora%20Flatiron%20New%20York' },
    { n: 'Chambers', cat: 'eat', area: 'Tribeca', boro: 'manhattan', fav: true, lat: 40.71471, lng: -74.00761, note: 'Tribeca · Underrated.', url: 'https://www.google.com/maps/search/?api=1&query=Chambers%20Tribeca%20New%20York' },
    { n: 'Comal', cat: 'eat', area: 'Lower East Side', boro: 'manhattan', fav: false, lat: 40.71905, lng: -73.99244, note: 'Lower East Side · Good tacos, easy night.', url: 'https://www.google.com/maps/search/?api=1&query=Comal%20Lower%20East%20Side%20New%20York' },
    { n: 'Tucci', cat: 'eat', area: 'Downtown', boro: 'manhattan', fav: false, lat: 40.72660, lng: -73.99587, note: 'NoHo · Vibey Italian — and an easier reservation than Carbone.', url: 'https://www.google.com/maps/search/?api=1&query=Tucci%20NoHo%20New%20York' },
    { n: 'Gramercy Tavern', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: true, lat: 40.73899, lng: -73.98948, note: 'Flatiron · Always good.', url: 'https://www.google.com/maps/search/?api=1&query=Gramercy%20Tavern%20Flatiron%20New%20York' },
    { n: 'Union Square Cafe', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: true, lat: 40.73776, lng: -73.98805, note: 'Union Square · One of Sam\'s favorites in Gramercy.', url: 'https://www.google.com/maps/search/?api=1&query=Union%20Square%20Cafe%20Union%20Square%20New%20York' },
    { n: 'Casa Mono', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: true, lat: 40.73612, lng: -73.98712, note: 'Gramercy · Fun Spanish spot.', url: 'https://www.google.com/maps/search/?api=1&query=Casa%20Mono%20Gramercy%20New%20York' },
    { n: 'Hawksmoor', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73953, lng: -73.98645, note: 'Gramercy · Good steak, British vibes.', url: 'https://www.google.com/maps/search/?api=1&query=Hawksmoor%20Gramercy%20New%20York' },
    { n: 'Jeju Noodle Bar', cat: 'eat', area: 'West Village', boro: 'manhattan', fav: false, lat: 40.73319, lng: -74.00737, note: 'West Village · Ramen.', url: 'https://www.google.com/maps/search/?api=1&query=Jeju%20Noodle%20Bar%20West%20Village%20New%20York' },
    { n: 'Raku', cat: 'eat', area: 'East Village', boro: 'manhattan', fav: true, lat: 40.72692, lng: -73.98755, note: 'East Village · Great udon.', url: 'https://www.google.com/maps/search/?api=1&query=Raku%20East%20Village%20New%20York' },
    { n: 'Fish Cheeks', cat: 'eat', area: 'Downtown', boro: 'manhattan', fav: false, lat: 40.72614, lng: -73.99323, note: 'NoHo · Thai, fun.', url: 'https://www.google.com/maps/search/?api=1&query=Fish%20Cheeks%20NoHo%20New%20York' },
    { n: 'Freemans', cat: 'eat', area: 'Lower East Side', boro: 'manhattan', fav: false, lat: 40.72265, lng: -73.99247, img: 'https://aybkcrmbdvuxenljqkab.supabase.co/storage/v1/object/public/site/recs/freemans.jpg', note: 'Lower East Side · Down a graffiti alley, taxidermy on the walls. A New York classic.', url: 'https://www.google.com/maps/search/?api=1&query=Freemans%20Lower%20East%20Side%20New%20York' },
    { n: 'Banzarbar', cat: 'eat', area: 'Lower East Side', boro: 'manhattan', fav: false, lat: 40.72268, lng: -73.99244, note: 'Lower East Side · The 14-seat speakeasy upstairs at Freemans. Go for a nightcap.', url: 'https://www.google.com/maps/search/?api=1&query=Banzarbar%20Lower%20East%20Side%20New%20York' },
    { n: 'Anita La Mamma del Gelato', cat: 'eat', area: 'UES', boro: 'manhattan', fav: false, lat: 40.77473, lng: -73.95412, note: 'Multiple · Gelato worth the line.', url: 'https://www.google.com/maps/search/?api=1&query=Anita%20La%20Mamma%20del%20Gelato%20New%20York' },
    { n: 'Caffè Panna', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: true, lat: 40.73699, lng: -73.98679, note: 'Gramercy · Jenni\'s fav ice cream.', url: 'https://www.google.com/maps/search/?api=1&query=Caff%C3%A8%20Panna%20Gramercy%20New%20York' },
    { n: 'Venchi', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73736, lng: -73.99034, note: 'Multiple · Italian chocolate + gelato. The wall of chocolate.', url: 'https://www.google.com/maps/search/?api=1&query=Venchi%20New%20York' },
    { n: 'Hani\'s Bakery & Cafe', cat: 'eat', area: 'East Village', boro: 'manhattan', fav: false, lat: 40.72914, lng: -73.98994, note: 'East Village · Korean-ish pastry. The croissants.', url: 'https://www.google.com/maps/search/?api=1&query=Hani%27s%20Bakery%20%26%20Cafe%20East%20Village%20New%20York' },
    { n: 'Kith Treats', cat: 'eat', area: 'Downtown', boro: 'manhattan', fav: false, lat: 40.72595, lng: -73.99454, note: 'Multiple · Cereal soft-serve inside the streetwear store. Very New York.', url: 'https://www.google.com/maps/search/?api=1&query=Kith%20Treats%20New%20York' },
    { n: 'Daily Provisions', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73764, lng: -73.98767, note: 'Multiple · Crullers, egg sandwiches, the everyday one.', url: 'https://www.google.com/maps/search/?api=1&query=Daily%20Provisions%20New%20York' },
    { n: 'Los Tacos No. 1', cat: 'eat', area: 'Chelsea', boro: 'manhattan', fav: false, lat: 40.74073, lng: -74.00561, note: 'Multiple · The adobada. Standing room only, always.', url: 'https://www.google.com/maps/search/?api=1&query=Los%20Tacos%20No.%201%20New%20York' },
    { n: 'Santo Taco', cat: 'eat', area: 'Downtown', boro: 'manhattan', fav: true, lat: 40.72120, lng: -73.99685, note: 'Nolita · Good tacos.', url: 'https://www.google.com/maps/search/?api=1&query=Santo%20Taco%20Nolita%20New%20York' },
    { n: 'Huso', cat: 'eat', area: 'Tribeca', boro: 'manhattan', fav: false, lat: 40.71740, lng: -74.01063, note: 'Tribeca · Caviar tasting counter — a small, ridiculous treat.', url: 'https://www.google.com/maps/search/?api=1&query=Huso%20Tribeca%20New%20York' },
    { n: 'Sorate', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73798, lng: -73.98932, note: 'Union Square · Matcha.', url: 'https://www.google.com/maps/search/?api=1&query=Sorate%20Union%20Square%20New%20York' },
    { n: 'Penny', cat: 'eat', area: 'East Village', boro: 'manhattan', fav: true, lat: 40.73082, lng: -73.98971, note: 'East Village · Our go-to seafood. The shrimp is fire.', url: 'https://www.google.com/maps/search/?api=1&query=Penny%20East%20Village%20New%20York' },
    { n: 'Saint Tuesday', cat: 'eat', area: 'Tribeca', boro: 'manhattan', fav: false, lat: 40.71820, lng: -74.00175, note: 'Tribeca · Cozy basement jazz bar.', url: 'https://www.google.com/maps/search/?api=1&query=Saint%20Tuesday%20Tribeca%20New%20York' },
    { n: 'Elvis', cat: 'eat', area: 'Downtown', boro: 'manhattan', fav: false, lat: 40.72694, lng: -73.99278, note: 'NoHo · Fun, girly.', url: 'https://www.google.com/maps/search/?api=1&query=Elvis%20NoHo%20New%20York' },
    { n: 'Tokyo Record Bar', cat: 'eat', area: 'Greenwich', boro: 'manhattan', fav: false, lat: 40.73060, lng: -74.00022, note: 'Greenwich Village · Omakase where every course comes with a record side. Tiny, reservation-only.', url: 'https://www.google.com/maps/search/?api=1&query=Tokyo%20Record%20Bar%20Greenwich%20Village%20New%20York' },
    { n: 'Bar Miller', cat: 'eat', area: 'East Village', boro: 'manhattan', fav: false, lat: 40.72396, lng: -73.98083, note: 'East Village · Homey hipster omakase.', url: 'https://www.google.com/maps/search/?api=1&query=Bar%20Miller%20East%20Village%20New%20York' },
    { n: 'Office of Mr. Moto', cat: 'eat', area: 'East Village', boro: 'manhattan', fav: false, lat: 40.72682, lng: -73.98403, note: 'East Village · Low-key but cool omakase.', url: 'https://www.google.com/maps/search/?api=1&query=Office%20of%20Mr.%20Moto%20East%20Village%20New%20York' },
    { n: 'Crevette', cat: 'eat', area: 'West Village', boro: 'manhattan', fav: false, lat: 40.72962, lng: -74.00259, note: 'West Village · LA-ish seafood — bright, breezy, raw bar.', url: 'https://www.google.com/maps/search/?api=1&query=Crevette%20West%20Village%20New%20York' },
    { n: 'Coqodaq', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.74008, lng: -73.98875, note: 'Flatiron · Korean fried chicken in a gilded room. Overhyped, still fun.', url: 'https://www.google.com/maps/search/?api=1&query=Coqodaq%20Flatiron%20New%20York' },
    { n: 'Cervo\'s', cat: 'eat', area: 'Lower East Side', boro: 'manhattan', fav: true, lat: 40.71480, lng: -73.99135, note: 'Lower East Side', url: 'https://www.google.com/maps/search/?api=1&query=Cervo%27s%20Lower%20East%20Side%20New%20York' },
    { n: 'Sunn\'s', cat: 'eat', area: 'Lower East Side', boro: 'manhattan', fav: false, lat: 40.71438, lng: -73.99185, note: 'Lower East Side · Great Korean spot.', url: 'https://www.google.com/maps/search/?api=1&query=Sunn%27s%20Lower%20East%20Side%20New%20York' },
    { n: 'Café Zaffri', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73682, lng: -73.99183, note: 'Union Square · Overpriced, but a beautiful space.', url: 'https://www.google.com/maps/search/?api=1&query=Caf%C3%A9%20Zaffri%20Union%20Square%20New%20York' },
    { n: 'The Portrait Bar', cat: 'eat', area: 'NoMad', boro: 'manhattan', fav: false, lat: 40.74476, lng: -73.98733, note: 'NoMad · Plush hotel bar in the Fifth Avenue Hotel. Dressy, in a good way.', url: 'https://www.google.com/maps/search/?api=1&query=The%20Portrait%20Bar%20NoMad%20New%20York' },
    { n: 'Parcelle', cat: 'eat', area: 'Downtown', boro: 'manhattan', fav: false, lat: 40.71438, lng: -73.99189, note: 'Chinatown · Wine bar.', url: 'https://www.google.com/maps/search/?api=1&query=Parcelle%20Chinatown%20New%20York' },
    { n: 'Smithereens', cat: 'eat', area: 'East Village', boro: 'manhattan', fav: false, lat: 40.72776, lng: -73.98422, note: 'East Village · Hipsters and seafood.', url: 'https://www.google.com/maps/search/?api=1&query=Smithereens%20East%20Village%20New%20York' },
    { n: 'Dame', cat: 'eat', area: 'Greenwich', boro: 'manhattan', fav: true, lat: 40.72891, lng: -74.00168, note: 'Greenwich Village · Good seafood.', url: 'https://www.google.com/maps/search/?api=1&query=Dame%20Greenwich%20Village%20New%20York' },
    { n: 'Bridges', cat: 'eat', area: 'Downtown', boro: 'manhattan', fav: true, lat: 40.71390, lng: -73.99745, note: 'Chinatown · Classy but chill, French-ish.', url: 'https://www.google.com/maps/search/?api=1&query=Bridges%20Chinatown%20New%20York' },
    { n: 'Cosme', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73951, lng: -73.98840, note: 'Flatiron · Enrique Olvera. The husk meringue is fire.', url: 'https://www.google.com/maps/search/?api=1&query=Cosme%20Flatiron%20New%20York' },
    { n: 'Family Meal at Blue Hill', cat: 'eat', area: 'Greenwich', boro: 'manhattan', fav: false, lat: 40.73090, lng: -73.99860, note: 'Greenwich Village · Farm-to-table, minus the ceremony.', url: 'https://www.google.com/maps/search/?api=1&query=Family%20Meal%20at%20Blue%20Hill%20Greenwich%20Village%20New%20York' },
    { n: 'Sip & Guzzle', cat: 'eat', area: 'West Village', boro: 'manhattan', fav: false, lat: 40.73109, lng: -74.00220, note: 'West Village · Two bars in one — cocktails downstairs, serious ones up.', url: 'https://www.google.com/maps/search/?api=1&query=Sip%20%26%20Guzzle%20West%20Village%20New%20York' },
    { n: 'One White Street', cat: 'eat', area: 'Tribeca', boro: 'manhattan', fav: false, lat: 40.71850, lng: -74.00470, note: 'Tribeca · Really good food, a little fancy.', url: 'https://www.google.com/maps/search/?api=1&query=One%20White%20Street%20Tribeca%20New%20York' },
    { n: 'Malaparte', cat: 'eat', area: 'West Village', boro: 'manhattan', fav: false, lat: 40.73790, lng: -74.00760, note: 'West Village · Walk-in Italian. Go early, put your name down.', url: 'https://www.google.com/maps/search/?api=1&query=Malaparte%20West%20Village%20New%20York' },
    { n: 'Ci Siamo', cat: 'eat', area: 'Chelsea', boro: 'manhattan', fav: false, lat: 40.75260, lng: -73.99500, note: 'Hudson Yards · Live-fire Italian. Big room, big night.', url: 'https://www.google.com/maps/search/?api=1&query=Ci%20Siamo%20Hudson%20Yards%20New%20York' },
    { n: 'Lilia', cat: 'eat', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.71620, lng: -73.95440, note: 'Williamsburg · Pasta, yum.', url: 'https://www.google.com/maps/search/?api=1&query=Lilia%20Williamsburg%20Brooklyn' },
    { n: 'Misi', cat: 'eat', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.71050, lng: -73.96700, note: 'Williamsburg · Good pasta.', url: 'https://www.google.com/maps/search/?api=1&query=Misi%20Williamsburg%20Brooklyn' },
    { n: 'Public Records', cat: 'eat', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.68390, lng: -73.98800, note: 'Gowanus · Hipster sound system.', url: 'https://www.google.com/maps/search/?api=1&query=Public%20Records%20Gowanus%20Brooklyn' },
    { n: 'Eavesdrop', cat: 'eat', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.72440, lng: -73.95090, note: 'Greenpoint · Records, drinks, no attitude.', url: 'https://www.google.com/maps/search/?api=1&query=Eavesdrop%20Greenpoint%20Brooklyn' },
    { n: 'Saint Julivert Fisherie', cat: 'eat', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.68796, lng: -73.99554, note: 'Cobble Hill · Seafood from the La Vara team. Small and very good.', url: 'https://www.google.com/maps/search/?api=1&query=Saint%20Julivert%20Fisherie%20Cobble%20Hill%20Brooklyn' },
    { n: 'La Vara', cat: 'eat', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.68779, lng: -73.99562, note: 'Cobble Hill · Spanish tapas, one star. Worth the trip.', url: 'https://www.google.com/maps/search/?api=1&query=La%20Vara%20Cobble%20Hill%20Brooklyn' },
    { n: 'Lucali', cat: 'eat', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.68191, lng: -74.00040, note: 'Carroll Gardens · BYOB pizza, 30 seats, no reservations. Put your name down early.', url: 'https://www.google.com/maps/search/?api=1&query=Lucali%20Carroll%20Gardens%20Brooklyn' },
    { n: 'L\'Appartement 4F', cat: 'eat', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.69499, lng: -73.99479, note: 'Brooklyn Heights · French bakery. The croissant cereal.', url: 'https://www.google.com/maps/search/?api=1&query=L%27Appartement%204F%20Brooklyn%20Heights%20Brooklyn' },
    { n: 'Radio Bakery', cat: 'eat', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.73236, lng: -73.95485, note: 'Greenpoint · Pastries and sandwiches all day. Go in the morning.', url: 'https://www.google.com/maps/search/?api=1&query=Radio%20Bakery%20Greenpoint%20Brooklyn' },
    { n: 'Le Coucou', cat: 'eat', area: 'SoHo', boro: 'manhattan', fav: false, lat: 40.71917, lng: -74.00014, note: 'SoHo · French, in the 11 Howard hotel. The pretty special-occasion one downtown.', url: 'https://www.google.com/maps/search/?api=1&query=Le%20Coucou%20SoHo%20New%20York' },
    { n: 'Happier Grocery', cat: 'eat', area: 'SoHo', boro: 'manhattan', fav: false, lat: 40.71980, lng: -74.00430, note: 'SoHo · The photogenic wellness grocery. Smoothies, hot bar, very green.', url: 'https://www.google.com/maps/search/?api=1&query=Happier%20Grocery%20SoHo%20New%20York' },
    { n: 'Grandaisy Bakery', cat: 'eat', area: 'Tribeca', boro: 'manhattan', fav: false, lat: 40.71963, lng: -74.00614, note: 'Tribeca · Roman-style pizza bianca and good bread.', url: 'https://www.google.com/maps/search/?api=1&query=Grandaisy%20Bakery%20Tribeca%20New%20York' },
    { n: 'Rigor Hill Market', cat: 'eat', area: 'Tribeca', boro: 'manhattan', fav: false, lat: 40.71927, lng: -74.00604, note: 'Tribeca · Prepared foods from their own Hudson Valley farm.', url: 'https://www.google.com/maps/search/?api=1&query=Rigor%20Hill%20Market%20Tribeca%20New%20York' },
    { n: 'Dagon', cat: 'eat', area: 'UWS', boro: 'manhattan', fav: false, lat: 40.79098, lng: -73.97455, note: 'Upper West Side · Modern Israeli. Worth going uptown for.', url: 'https://www.google.com/maps/search/?api=1&query=Dagon%20Upper%20West%20Side%20New%20York' },
    { n: 'Blue Hill at Stone Barns', cat: 'eat', area: 'Upstate', boro: 'upstate', fav: false, lat: 41.10409, lng: -73.82852, note: 'Pocantico Hills · Dan Barber\'s farm. A tasting menu and a whole afternoon, 45 min north.', url: 'https://www.google.com/maps/search/?api=1&query=Blue%20Hill%20at%20Stone%20Barns%20Pocantico%20Hills%20NY' },
    { n: 'Jongro BBQ', cat: 'eat', area: 'Koreatown', boro: 'manhattan', fav: false, lat: 40.74736, lng: -73.98615, note: 'Koreatown · Tabletop grill, no reservations. The K-town anchor.', url: 'https://www.google.com/maps/search/?api=1&query=Jongro%20BBQ%20Koreatown%20New%20York' },
    { n: 'Karaoke City', cat: 'do', area: 'Koreatown', boro: 'manhattan', fav: false, lat: 40.74736, lng: -73.98615, note: 'Koreatown · 22 W 32nd, 7th floor. Private rooms, open very late.', url: 'https://www.google.com/maps/search/?api=1&query=Karaoke%20City%20Koreatown%20New%20York' },
    { n: 'Karaoke Boho', cat: 'do', area: 'Lower East Side', boro: 'manhattan', fav: false, lat: 40.72128, lng: -73.98836, note: 'Lower East Side · The Orchard St one. Cosier and less fluorescent than K-town. Book the room.', url: 'https://www.google.com/maps/search/?api=1&query=Karaoke%20Boho%20Orchard%20152%20Orchard%20St%20New%20York' },
    { n: 'Central Park', cat: 'do', area: 'UES', boro: 'manhattan', fav: false, lat: 40.78260, lng: -73.96540, note: 'Central Park · The whole thing. Enter at 72nd and wander.', url: 'https://www.google.com/maps/search/?api=1&query=Central%20Park%20Central%20Park%20New%20York' },
    { n: 'Prospect Park', cat: 'do', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.66210, lng: -73.96900, note: 'Prospect Heights · Olmsted\'s other one. Bigger meadow, fewer tourists.', url: 'https://www.google.com/maps/search/?api=1&query=Prospect%20Park%20Prospect%20Heights%20Brooklyn' },
    { n: 'Guggenheim', cat: 'do', area: 'UES', boro: 'manhattan', fav: true, lat: 40.78278, lng: -73.95917, note: 'Upper East Side', url: 'https://www.google.com/maps/search/?api=1&query=Guggenheim%20Upper%20East%20Side%20New%20York' },
    { n: 'Cooper Hewitt', cat: 'do', area: 'UES', boro: 'manhattan', fav: true, lat: 40.78556, lng: -73.95889, note: 'Upper East Side', url: 'https://www.google.com/maps/search/?api=1&query=Cooper%20Hewitt%20Upper%20East%20Side%20New%20York' },
    { n: 'MoMA', cat: 'do', area: 'Midtown', boro: 'manhattan', fav: false, lat: 40.76139, lng: -73.97750, note: 'Midtown · Ten minutes from the Pierre. Go early.', url: 'https://www.google.com/maps/search/?api=1&query=MoMA%20Midtown%20New%20York' },
    { n: 'Storm King Art Center', cat: 'do', area: 'Upstate', boro: 'upstate', fav: false, lat: 41.39944, lng: -74.05472, note: 'Hudson Valley · 500 acres of monumental sculpture upstate. A whole day, and worth it.', url: 'https://www.google.com/maps/search/?api=1&query=Storm%20King%20Art%20Center%20Hudson%20Valley%20NY' },
    { n: 'David Zwirner', cat: 'do', area: 'Chelsea', boro: 'manhattan', fav: false, lat: 40.74620, lng: -74.00580, note: 'Chelsea · Anchor of the Chelsea gallery walk. Free.', url: 'https://www.google.com/maps/search/?api=1&query=David%20Zwirner%20Chelsea%20New%20York' },
    { n: 'Gagosian', cat: 'do', area: 'Chelsea', boro: 'manhattan', fav: true, lat: 40.74830, lng: -74.00430, note: 'Chelsea', url: 'https://www.google.com/maps/search/?api=1&query=Gagosian%20Chelsea%20New%20York' },
    { n: 'Hauser & Wirth', cat: 'do', area: 'Chelsea', boro: 'manhattan', fav: true, lat: 40.74690, lng: -74.00500, note: 'Chelsea', url: 'https://www.google.com/maps/search/?api=1&query=Hauser%20%26%20Wirth%20Chelsea%20New%20York' },
    { n: 'kurimanzutto', cat: 'do', area: 'Chelsea', boro: 'manhattan', fav: false, lat: 40.74640, lng: -74.00570, note: 'Chelsea · Mexico City gallery\'s New York space.', url: 'https://www.google.com/maps/search/?api=1&query=kurimanzutto%20Chelsea%20New%20York' },
    { n: 'The High Line', cat: 'do', area: 'West Village', boro: 'manhattan', fav: true, lat: 40.73990, lng: -74.00650, note: 'Meatpacking', url: 'https://www.google.com/maps/search/?api=1&query=The%20High%20Line%20Meatpacking%20New%20York' },
    { n: 'Little Island', img: 'https://aybkcrmbdvuxenljqkab.supabase.co/storage/v1/object/public/site/recs/little-island.jpg', cat: 'do', area: 'West Village', boro: 'manhattan', fav: false, lat: 40.73806, lng: -74.01083, note: 'Meatpacking · The park on tulips in the Hudson. Free, strange, lovely.', url: 'https://www.google.com/maps/search/?api=1&query=Little%20Island%20Meatpacking%20New%20York' },
    { n: 'The Edge', cat: 'do', area: 'Chelsea', boro: 'manhattan', fav: false, lat: 40.75380, lng: -74.00210, note: 'Hudson Yards · Glass floor, 100 storeys up. Do it at sunset.', url: 'https://www.google.com/maps/search/?api=1&query=The%20Edge%20Hudson%20Yards%20New%20York' },
    { n: 'Chelsea Piers Golf Club', cat: 'do', area: 'Chelsea', boro: 'manhattan', fav: false, lat: 40.74610, lng: -74.00790, note: 'Chelsea · Four-tier driving range over the Hudson. Absurd and great.', url: 'https://www.google.com/maps/search/?api=1&query=Chelsea%20Piers%20Golf%20Club%20Chelsea%20New%20York' },
    { n: 'The Ramble', cat: 'do', area: 'UES', boro: 'manhattan', fav: true, lat: 40.77842, lng: -73.97137, note: 'Central Park', url: 'https://www.google.com/maps/search/?api=1&query=The%20Ramble%20Central%20Park%20New%20York' },
    { n: 'Madison Square Park', cat: 'do', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.74167, lng: -73.98806, note: 'Flatiron · Shake Shack\'s original, plus whatever sculpture is up.', url: 'https://www.google.com/maps/search/?api=1&query=Madison%20Square%20Park%20Flatiron%20New%20York' },
    { n: 'Union Square Greenmarket', cat: 'do', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73620, lng: -73.99060, note: 'Union Square · Mon/Wed/Fri/Sat. The best browsing in the city.', url: 'https://www.google.com/maps/search/?api=1&query=Union%20Square%20Greenmarket%20Union%20Square%20New%20York' },
    { n: 'New York Public Library', img: 'https://aybkcrmbdvuxenljqkab.supabase.co/storage/v1/object/public/site/recs/nypl.jpg', cat: 'do', area: 'Midtown', boro: 'manhattan', fav: false, lat: 40.75318, lng: -73.98225, note: 'Midtown · The Beaux-Arts main branch. Walk past the lions into the Rose Reading Room.', url: 'https://www.google.com/maps/search/?api=1&query=New%20York%20Public%20Library%20Midtown%20New%20York' },
    { n: 'Moynihan Train Hall', cat: 'do', area: 'Midtown', boro: 'manhattan', fav: false, lat: 40.75111, lng: -73.99528, note: 'Midtown · The good half of Penn Station — a glass-roofed hall in the old post office.', url: 'https://www.google.com/maps/search/?api=1&query=Moynihan%20Train%20Hall%20Midtown%20New%20York' },
    { n: 'Minnewaska State Park Preserve', cat: 'do', area: 'Upstate', boro: 'upstate', fav: false, lat: 41.73519, lng: -74.23914, note: 'New Paltz · Our hike. Clifftop carriage roads and the sky lakes, 90 min north.', url: 'https://www.google.com/maps/search/?api=1&query=Minnewaska%20State%20Park%20Preserve%20New%20Paltz%20NY' },
    { n: 'Hudson Hills Golf Course', cat: 'do', area: 'Upstate', boro: 'upstate', fav: false, lat: 41.20150, lng: -73.85230, note: 'Ossining · Public Westchester course, 45 min up. Rolling and scenic.', url: 'https://www.google.com/maps/search/?api=1&query=Hudson%20Hills%20Golf%20Course%20Ossining%20NY' },
    { n: 'Centennial Golf Club', cat: 'do', area: 'Upstate', boro: 'upstate', fav: false, lat: 41.42417, lng: -73.65583, note: 'Carmel · 27 holes by Larry Nelson. The best public track in the Hudson Valley.', url: 'https://www.google.com/maps/search/?api=1&query=Centennial%20Golf%20Club%20Carmel%20NY' },
    { n: 'Balthazar', cat: 'eat', area: 'SoHo', boro: 'manhattan', fav: true, lat: 40.72266, lng: -73.99836, note: 'SoHo', url: 'https://www.google.com/maps/search/?api=1&query=Balthazar%20SoHo%20New%20York' },
    { n: 'Le Bernardin', cat: 'eat', area: 'Midtown', boro: 'manhattan', fav: true, lat: 40.76175, lng: -73.98188, note: 'Midtown', url: 'https://www.google.com/maps/search/?api=1&query=Le%20Bernardin%20Midtown%20New%20York' },
    { n: 'Gilder Center', cat: 'do', area: 'UWS', boro: 'manhattan', fav: false, lat: 40.78148, lng: -73.97487, note: 'Upper West Side · The new wing of the Natural History Museum — go for the canyon-like atrium alone.', url: 'https://www.google.com/maps/search/?api=1&query=Gilder%20Center%20Upper%20West%20Side%20New%20York' },
    { n: 'Perrotin', cat: 'do', area: 'Lower East Side', boro: 'manhattan', fav: false, lat: 40.71937, lng: -73.98873, note: 'Lower East Side · Big blue-chip gallery in the old Beckenstein building. Free.', url: 'https://www.google.com/maps/search/?api=1&query=Perrotin%20Lower%20East%20Side%20New%20York' },
    { n: 'Sixteen Mill Bakeshop', cat: 'eat', area: 'Brooklyn', boro: 'brooklyn', fav: false, lat: 40.67760, lng: -73.98780, note: 'Gowanus · Window-service bakery, all gluten-free and vegan. Worth the detour.', url: 'https://www.google.com/maps/search/?api=1&query=Sixteen%20Mill%20Bakeshop%20Gowanus%20Brooklyn%20New%20York' },
    { n: 'Frenchette', cat: 'eat', area: 'Tribeca', boro: 'manhattan', fav: false, lat: 40.71964, lng: -74.00576, note: 'Tribeca · The Tribeca brasserie. Sit at the bar if the room is booked.', url: 'https://www.google.com/maps/search/?api=1&query=Frenchette%20Tribeca%20New%20York' },
    { n: 'Or\'esh', cat: 'eat', area: 'SoHo', boro: 'manhattan', fav: false, lat: 40.72613, lng: -74.00015, note: 'SoHo · Live-fire Levantine cooking. The hardest reservation in SoHo right now.', url: 'https://www.google.com/maps/search/?api=1&query=Or%27esh%20SoHo%20New%20York' },
    { n: 'Holywater', cat: 'eat', area: 'Tribeca', boro: 'manhattan', fav: false, lat: 40.71564, lng: -74.00795, note: 'Tribeca · Basement cocktail bar with a New Orleans streak. Dark and good.', url: 'https://www.google.com/maps/search/?api=1&query=Holywater%20Tribeca%20New%20York' },
    { n: 'Weather Up', cat: 'eat', area: 'Tribeca', boro: 'manhattan', fav: false, lat: 40.71679, lng: -74.00847, note: 'Tribeca · White-tile classic cocktails, and the best ice in the city. $1 oysters early.', url: 'https://www.google.com/maps/search/?api=1&query=Weather%20Up%20Tribeca%20New%20York' },
    { n: "Or'esh", cat: 'eat', area: 'SoHo', boro: 'manhattan', fav: false, lat: 40.72590, lng: -74.00160, note: 'SoHo', url: 'https://www.google.com/maps/search/?api=1&query=Or%27esh%20450%20W%20Broadway%20New%20York' },
    { n: 'Skin Contact', cat: 'eat', area: 'Lower East Side', boro: 'manhattan', fav: false, lat: 40.71766, lng: -73.99017, note: 'Lower East Side · Natural wine, orange-forward, with snacks that punch above the room.', url: 'https://www.google.com/maps/search/?api=1&query=Skin%20Contact%20Lower%20East%20Side%20New%20York' },
    { n: 'West Side Highway', cat: 'do', area: 'West Village', boro: 'manhattan', fav: false, lat: 40.73400, lng: -74.01000, img: 'https://aybkcrmbdvuxenljqkab.supabase.co/storage/v1/object/public/site/recs/west-side-highway.jpg', note: 'Hudson River · The riverside path. Walk or bike it north at golden hour.', url: 'https://www.google.com/maps/search/?api=1&query=West%20Side%20Highway%20Hudson%20River%20Park%20New%20York' },
    { n: 'Pete\'s Tavern', cat: 'eat', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73558, lng: -73.98698, img: 'https://aybkcrmbdvuxenljqkab.supabase.co/storage/v1/object/public/site/recs/petes-tavern.jpg', note: 'Gramercy · Pouring since 1864 and looks it, in the best way. Especially good in snow.', url: 'https://www.google.com/maps/search/?api=1&query=Pete%27s%20Tavern%20Gramercy%20New%20York' },
    { n: 'The Peninsula New York', cat: 'stay', area: 'Midtown', boro: 'manhattan', fav: false, lat: 40.76148, lng: -73.97479, note: 'Midtown · Grand old-school luxury, four blocks from the Pierre. Expensive!', url: 'https://www.google.com/maps/search/?api=1&query=The%20Peninsula%20New%20York%20New%20York' },
    { n: '1 Hotel Central Park', cat: 'stay', area: 'Midtown', boro: 'manhattan', fav: false, lat: 40.76432, lng: -73.97650, note: 'Midtown · Reclaimed wood and greenery, steps off the park.', url: 'https://www.google.com/maps/search/?api=1&query=1%20Hotel%20Central%20Park%20New%20York' },
    { n: 'PUBLIC Hotel', cat: 'stay', area: 'Lower East Side', boro: 'manhattan', fav: false, lat: 40.72281, lng: -73.99174, note: 'Lower East Side · Ian Schrager\'s downtown one — great bar.', url: 'https://www.google.com/maps/search/?api=1&query=PUBLIC%20Hotel%20New%20York' },
    { n: 'Hyatt Union Square', cat: 'stay', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73340, lng: -73.98950, note: 'Union Square · Well placed for downtown dinners.', url: 'https://www.google.com/maps/search/?api=1&query=Hyatt%20Union%20Square%20New%20York' },
    { n: 'Made Hotel', cat: 'stay', area: 'NoMad', boro: 'manhattan', fav: false, lat: 40.74606, lng: -73.98800, note: 'NoMad · Warm and low-lit, with a good rooftop.', url: 'https://www.google.com/maps/search/?api=1&query=Made%20Hotel%20New%20York' },
    { n: 'The Marlton', cat: 'stay', area: 'Greenwich', boro: 'manhattan', fav: false, lat: 40.73273, lng: -73.99674, note: 'Greenwich Village · Tiny Parisian rooms off Washington Square.', url: 'https://www.google.com/maps/search/?api=1&query=The%20Marlton%20New%20York' },
    { n: 'The Manner', cat: 'stay', area: 'SoHo', boro: 'manhattan', fav: false, lat: 40.72520, lng: -74.00390, note: 'SoHo · New townhouse-y one on a quiet block.', url: 'https://www.google.com/maps/search/?api=1&query=The%20Manner%20New%20York' },
    { n: 'Hotel Chelsea', cat: 'stay', area: 'Chelsea', boro: 'manhattan', fav: false, lat: 40.74423, lng: -73.99671, note: 'Chelsea · The legendary one, restored.', url: 'https://www.google.com/maps/search/?api=1&query=Hotel%20Chelsea%20222%20W%2023rd%20St%20New%20York' },
    { n: 'W New York', cat: 'stay', area: 'Gramercy', boro: 'manhattan', fav: false, lat: 40.73659, lng: -73.98899, note: 'Union Square, Times Square or Downtown · Three of them.', url: 'https://www.google.com/maps/search/?api=1&query=W%20Hotels%20Manhattan%20New%20York' },
    { n: 'Arlo Hotels', cat: 'stay', area: 'NoMad', boro: 'manhattan', fav: false, lat: 40.74627, lng: -73.98455, note: 'SoHo, NoMad or Midtown · Three of them. Small rooms, good prices.', url: 'https://www.google.com/maps/search/?api=1&query=Arlo%20Hotels%20New%20York' },
    { n: 'Park Lane New York', cat: 'stay', area: 'Midtown', boro: 'manhattan', fav: false, lat: 40.76566, lng: -73.97636, note: 'Central Park South · Big park views from the upper floors', url: 'https://www.google.com/maps/search/?api=1&query=Park%20Lane%20New%20York%20New%20York' },
    { n: 'citizenM Times Square', cat: 'stay', area: 'Midtown', boro: 'manhattan', fav: false, lat: 40.76175, lng: -73.98488, note: 'Midtown · Compact and modern, reliable mid-price', url: 'https://www.google.com/maps/search/?api=1&query=citizenM%20Times%20Square%20New%20York' },
    { n: 'Moxy Chelsea', cat: 'stay', area: 'Chelsea', boro: 'manhattan', fav: false, lat: 40.74620, lng: -73.99094, note: 'Chelsea · Small rooms, good rooftop, sensible rate', url: 'https://www.google.com/maps/search/?api=1&query=Moxy%20Chelsea%20New%20York' },
  ];

















  var CAT = {
    venue: { color: '#E53C2D', label: 'Wedding & welcome' },
    hotel: { color: '#E5A11F', label: 'Our room blocks' },
    stay:  { color: '#7A5AA6', label: 'Other hotels' },
    eat:   { color: '#5C8A52', label: 'Eat' },
    do:    { color: '#2F6DB5', label: 'Do' }
  };

  // MTA trunk-line colors, keyed by the first route character.
  var TRUNK = {
    '1':'#EE352E','2':'#EE352E','3':'#EE352E',
    '4':'#00933C','5':'#00933C','6':'#00933C',
    '7':'#B933AD',
    'A':'#0039A6','C':'#0039A6','E':'#0039A6',
    'B':'#FF6319','D':'#FF6319','F':'#FF6319','M':'#FF6319',
    'N':'#FCCC0A','Q':'#FCCC0A','R':'#FCCC0A','W':'#FCCC0A',
    'G':'#6CBE45','J':'#996633','Z':'#996633','L':'#A7A9AC','S':'#808183'
  };

  // Soft palette for neighborhood fills (NYT-ish distinct-but-muted).
  var PAL = ['#E7A6A0','#9EC4D6','#E7CE87','#A8C9A0','#D6A9CB','#E9B98A',
             '#8FB7B0','#C8B6DC','#E3B7B0','#B4C98E','#9DB8D8','#D9C08A'];

  function hash(s){ var h=0; s=s||''; for(var i=0;i<s.length;i++){h=(h*31+s.charCodeAt(i))>>>0;} return h; }

  // Figure out a subway segment's color by scanning ALL its property values for a
  // route designation (1,2,3,A,C,E...) — robust to whatever the field is named.
  var ROUTE_ORDER = ['1','2','3','4','5','6','7','A','C','E','B','D','F','M','N','Q','R','W','G','J','Z','L','S'];
  function routeColor(props){
    var s = ' ';
    for (var k in props){ if(props.hasOwnProperty(k)) s += ' ' + props[k]; }
    s = s.toUpperCase();
    for (var i=0;i<ROUTE_ORDER.length;i++){
      var t = ROUTE_ORDER[i];
      var re = new RegExp('(^|[^A-Z0-9])' + t + '([^A-Z0-9]|$)');
      if (re.test(s)) return TRUNK[t];
    }
    return '#8a8a8a';
  }

  // Build the subway key: group route names by their color, in trunk order.
  function buildSubwayKey(features){
    var order = ['#D82233','#009952','#9A38A1','#0062CF','#EB6800','#FCCC0A','#6CBE45','#996633','#A7A9AC','#808183'];
    var byColor = {};
    features.forEach(function(f){
      var c = (f.properties.color||'').toUpperCase(), r = f.properties.route;
      if(!c || !r || /X$/.test(r)) return;   // skip express duplicates like 6X/FX
      (byColor[c] = byColor[c] || {})[r] = 1;
    });
    var colors = Object.keys(byColor).sort(function(a,b){
      var ia=order.indexOf(a), ib=order.indexOf(b);
      return (ia<0?99:ia) - (ib<0?99:ib);
    });
    var html = '<div class="sk-title">Subway lines</div>';
    colors.forEach(function(c){
      var routes = Object.keys(byColor[c]).sort();
      html += '<span class="sk-row"><i style="background:'+c+'"></i>'+routes.join(' ')+'</span>';
    });
    return html;
  }

  // Try a list of URLs; resolve with the first that returns valid GeoJSON.
  function tryFetch(urls){
    var i = 0;
    function next(){
      if (i >= urls.length) return Promise.resolve(null);
      return fetch(urls[i++]).then(function(r){ return r.ok ? r.json() : next(); })
        .then(function(j){ return (j && (j.features || j.type)) ? j : next(); })
        .catch(function(){ return next(); });
    }
    return next();
  }

  // Bundled in the repo (built from the MTA GTFS feed + NYC neighborhood data) —
  // no third-party CDN dependency at runtime.
  var NEIGH    = ['data/neighborhoods.geojson'];
  var LINES    = ['data/subway-lines.geojson'];
  var STATIONS = ['data/subway-stations.geojson'];

  function prop(p, keys){ for(var i=0;i<keys.length;i++){ if(p && p[keys[i]]!=null && p[keys[i]]!=='') return p[keys[i]]; } return ''; }

  // ---- boot ---------------------------------------------------------------
  function loadCSS(href){ var l=document.createElement('link'); l.rel='stylesheet'; l.href=href; document.head.appendChild(l); }
  function loadJS(src,cb){ var s=document.createElement('script'); s.src=src; s.onload=cb; document.head.appendChild(s); }

  loadCSS('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css');
  loadJS('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', init);

  function init(){
    var mode = el.getAttribute('data-mode') || 'recs';
    var center = mode === 'hotels' ? [40.7620, -73.9740] : [40.7440, -73.9790];
    var zoom   = mode === 'hotels' ? 13.3 : (mode === 'all' ? 13 : 12.5);

    var isTouch = window.matchMedia('(hover: none)').matches || 'ontouchstart' in window;
    var map = L.map(el, { scrollWheelZoom:false, zoomControl:false,
                               dragging: !isTouch, tap:true }).setView(center, zoom);

    // Touch: the map stays inert until tapped, so a scrolling finger never gets
    // trapped. Tapping activates panning; scrolling it off screen releases it.
    if (isTouch) {
      var hint = document.createElement('div');
      hint.className = 'map-hint';
      hint.textContent = 'tap the map to explore';
      el.appendChild(hint);
      el.addEventListener('click', function () {
        if (el.classList.contains('map-live')) return;
        el.classList.add('map-live');
        map.dragging.enable();
      });
      window.addEventListener('scroll', function () {
        var r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight) {
          el.classList.remove('map-live');
          map.dragging.disable();
        }
      }, { passive:true });
    }
    L.control.zoom({ position:'topleft' }).addTo(map);

    /* Basemap. This was CARTO Voyager until 22 Aug 2026, when CARTO began
       requiring an API key on basemaps.cartocdn.com and started stamping
       unauthenticated tiles with a repeating "API KEY REQUIRED" watermark --
       which is what guests were seeing across the whole map. A free key exists,
       but CARTO are retiring the raster service outright, so a key would only
       have bought time.

       Esri's World Light Gray Canvas is the closest thing to Voyager's muted
       palette that needs no key. If it ever fails, we fall back to plain
       OpenStreetMap rather than leaving guests with an empty grid -- OSM is
       busier and greener than the site's palette, but it always works. */
    var OSM_FALLBACK = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
    var base = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      { attribution: '&copy; OpenStreetMap contributors &copy; Esri', maxZoom: 16 }
    ).addTo(map);

    var swapped = false, tileErrors = 0;
    base.on('tileerror', function () {
      // A single missing tile at the edge of coverage is normal; a broken
      // provider is not. Three failures is the line.
      if (swapped || ++tileErrors < 3) return;
      swapped = true;
      map.removeLayer(base);
      L.tileLayer(OSM_FALLBACK, {
        attribution: '&copy; OpenStreetMap contributors', maxZoom: 19
      }).addTo(map);
    });

    // Stacking order via panes: neighborhoods < subway casing < subway lines < markers.
    map.createPane('hoodPane').style.zIndex = 350;
    map.createPane('subCasePane').style.zIndex = 440;
    map.createPane('subLinePane').style.zIndex = 450;
    map.createPane('subStopPane').style.zIndex = 460;

    var HOOD_OPACITY = 0.42, HOOD_FADED = 0.30;

    var hoods = L.layerGroup();
    var subway = L.layerGroup();
    // Pins split into separate toggle groups so hotels and places are independent.
    var gVenues = L.layerGroup();  // wedding & welcome
    var gHotels = L.layerGroup();  // hotels we hold blocks at
    var gStays  = L.layerGroup();  // hotels guests book themselves
    var gPlaces = L.layerGroup();  // eat & do
    var hoodGeo = null;         // reference so we can fade/restore
    var subwayOn = false;
    var STATION_ZOOM = 15;      // stations only appear once zoomed in

    drawPins(mode === 'recs'
      ? { venue:gVenues, hotel:gVenues, stay:null, eat:gPlaces, do:gPlaces }
      : { venue:gVenues, hotel:gHotels, stay:gStays, eat:gPlaces, do:gPlaces });
    // Defaults: travel map focuses on hotels; recs map focuses on places. Venues on both.
    gVenues.addTo(map);
    if (mode === 'all') { gHotels.addTo(map); gStays.addTo(map); gPlaces.addTo(map); }
    else if (mode === 'hotels') { gHotels.addTo(map); gStays.addTo(map); }
    else gPlaces.addTo(map);

    // Layer control starts with the pin groups; each data layer is added ONLY once
    // its GeoJSON actually loads with features — so a toggle never appears (or
    // fades neighborhoods) over empty data.
    // Layer names carry their own colour swatch, so the toggle box IS the key.
    function swatch(c){ return '<i class="lgd" style="background:' + c + '"></i>'; }
    // A wedding-only guest has no welcome party, so the layer must not be
    // called "Wedding & welcome". The pin was already gated; the legend was
    // not, which advertised an event they aren't invited to.
    var N_VENUE = swatch(CAT.venue.color) +
      (seesWelcome() ? CAT.venue.label : seesVenueFri() ? 'Wedding &amp; rehearsal' : 'The wedding');
    var N_HOTEL = swatch(CAT.hotel.color) + CAT.hotel.label;
    var N_STAY  = swatch(CAT.stay.color)  + CAT.stay.label;
    var N_PLACE = '<i class="lgd lgd-split"></i>Eat &amp; do';
    var N_HOOD  = '<i class="lgd lgd-hood"></i>Neighborhoods';
    var N_SUB   = '<i class="lgd lgd-sub"></i>Subway lines';

    var ctl = L.control.layers(null, {}, { collapsed:false, position:'topright' }).addTo(map);
    if (mode === 'recs') {
      // One combined pin group here: the Pierre, Chinese Tuxedo (tier-gated) and
      // the room-block hotels. "Other hotels" belongs on the hotels page only.
      ctl.addOverlay(gVenues, '<i class="lgd" style="background:' + CAT.venue.color + '"></i>' +
        (seesWelcome() ? 'Wedding &amp; hotels' : 'Wedding &amp; hotels'));
      ctl.addOverlay(gPlaces, N_PLACE);
    } else {
      ctl.addOverlay(gVenues, N_VENUE);
      ctl.addOverlay(gHotels, N_HOTEL);
      ctl.addOverlay(gStays,  N_STAY);
      ctl.addOverlay(gPlaces, N_PLACE);
    }

    // ---- expand to full screen ---------------------------------------------
    var expandBtn = null;
    var expandCtl = L.control({ position:'topleft' });
    expandCtl.onAdd = function(){
      var d = L.DomUtil.create('div', 'sjmap-expand-wrap');
      expandBtn = L.DomUtil.create('button', 'sjmap-expand', d);
      expandBtn.type = 'button';
      expandBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
      expandBtn.title = 'Full screen';
      expandBtn.setAttribute('aria-label', 'Expand map to full screen');
      L.DomEvent.disableClickPropagation(d);
      L.DomEvent.on(expandBtn, 'click', function(e){ L.DomEvent.preventDefault(e); toggleFull(); });
      return d;
    };
    expandCtl.addTo(map);

    function toggleFull(force){
      var on = (typeof force === 'boolean') ? force : !el.classList.contains('is-full');
      el.classList.toggle('is-full', on);
      document.body.classList.toggle('map-full', on);
      if (!on) document.body.style.overflow = '';   // never strand the page
      if (expandBtn) {
        expandBtn.innerHTML = on ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>';
        expandBtn.title = on ? 'Exit full screen' : 'Full screen';
        expandBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'Expand map to full screen');
      }
      if (on) { map.dragging.enable(); map.scrollWheelZoom.enable(); el.classList.add('map-live'); }
      else if (isTouch) { map.dragging.disable(); map.scrollWheelZoom.disable(); }
      requestAnimationFrame(function(){ map.invalidateSize({ animate:false }); });
      setTimeout(function(){ map.invalidateSize({ animate:false }); }, 180);
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && el.classList.contains('is-full')) toggleFull(false);
    });

    // The chip filter drives the map: show only the matching pins and zoom to them.
    document.addEventListener('sj:filter', function (e) {
      var d = e.detail || {};
      var v = d.area || 'manhattan';
      var hotels = d.kind === 'hotels';
      var shown = [];
      Object.keys(markerIndex).forEach(function (name) {
        var rec = markerIndex[name];
        if (!rec || !rec.place) return;
        var p = rec.place;
        var mine = hotels ? (p.cat === 'hotel' || p.cat === 'stay')
                          : (p.cat === 'eat'   || p.cat === 'do');
        if (!mine) return;
        var grp = hotels ? (p.cat === 'hotel' ? gHotels : gStays) : gPlaces;
        var ok;
        if (hotels) {
          ok = v === 'all'   ? true
             : v === 'block' ? p.cat === 'hotel'
             : v === 'other' ? p.cat === 'stay'
                             : p.hood === v;
        } else {
          ok = v === 'fav'       ? p.fav === true
             : v === 'manhattan' ? p.boro === 'manhattan'
                                 : p.area === v;
        }
        if (ok) { if (!grp.hasLayer(rec.marker)) grp.addLayer(rec.marker); shown.push([p.lat, p.lng]); }
        else if (grp.hasLayer(rec.marker)) grp.removeLayer(rec.marker);
      });
      if (shown.length) {
        map.fitBounds(L.latLngBounds(shown).pad(0.18), { animate:true, maxZoom:15 });
      }
    });

    // Hovering a card in the recs list nudges the map to that pin.
    document.addEventListener('sj:focus', function (e) {
      var d = e.detail || {}; if (typeof d.lat !== 'number') return;
      map.panTo([d.lat, d.lng], { animate:true, duration:.4 });
      var rec = markerIndex[d.name];
      if (rec && rec.marker && rec.marker.openPopup) rec.marker.openPopup();
    });

    function styleHoods(){
      if(!hoodGeo) return;
      hoodGeo.setStyle(function(f){
        var name = prop(f.properties, ['neighborhood','name','NTAName','ntaname','nta2020','NTANAME']);
        return { color:'#ffffff', weight:1, fillColor: PAL[hash(name)%PAL.length],
                 fillOpacity: subwayOn ? HOOD_FADED : HOOD_OPACITY };
      });
    }

    // Neighborhoods (colored polygons + labels)
    tryFetch(NEIGH).then(function(gj){
      if(!gj || !(gj.features && gj.features.length)) return;
      hoodGeo = L.geoJSON(gj, {
        pane:'hoodPane',
        onEachFeature: function(f, layer){
          var name = prop(f.properties, ['neighborhood','name','NTAName','ntaname','nta2020','NTANAME']);
          if(name) layer.bindTooltip(name, {sticky:true});
        }
      }).addTo(hoods);
      styleHoods();
      ctl.addOverlay(hoods, N_HOOD);
    });

    // Subway lines — white casing beneath, colored route on top. Only wired up
    // if we actually receive line features.
    var subKeyCtl = null;
    tryFetch(LINES).then(function(gj){
      if(!gj || !(gj.features && gj.features.length)) return;
      L.geoJSON(gj, {                       // casing
        pane:'subCasePane',
        style: function(){ return { color:'#ffffff', weight:8, opacity:0.95, lineCap:'round' }; }
      }).addTo(subway);
      L.geoJSON(gj, {                       // colored route
        pane:'subLinePane',
        style: function(f){
          var c = (f.properties && f.properties.color) || routeColor(f.properties);
          return { color:c, weight:4, opacity:1, lineCap:'round' };
        },
        onEachFeature: function(f, layer){
          var r = f.properties && f.properties.route;
          if(r) layer.bindTooltip(r + ' train', { sticky:true, className:'sjmap-linetip' });
        }
      }).addTo(subway);
      ctl.addOverlay(subway, N_SUB);

      // Build a subway key (MTA color → line letters/numbers), shown only when
      // the Subway layer is on.
      subKeyCtl = L.control({ position:'bottomright' });
      subKeyCtl.onAdd = function(){
        var d = L.DomUtil.create('div', 'sjmap-legend sjmap-subkey');
        d.innerHTML = buildSubwayKey(gj.features);
        return d;
      };
    });

    // Subway stations — hidden at city-wide zoom, revealed only when zoomed in.
    var stationsGeo = null;
    function updateStations(){
      if(!stationsGeo) return;
      var show = subwayOn && map.getZoom() >= STATION_ZOOM;
      if(show && !map.hasLayer(stationsGeo)) stationsGeo.addTo(map);
      else if(!show && map.hasLayer(stationsGeo)) map.removeLayer(stationsGeo);
    }
    tryFetch(STATIONS).then(function(gj){
      if(!gj || !(gj.features && gj.features.length)) return;
      stationsGeo = L.geoJSON(gj, {
        pane:'subStopPane',
        pointToLayer: function(f, latlng){
          return L.circleMarker(latlng, { pane:'subStopPane', radius:2.6, color:'#333', weight:1, fillColor:'#fff', fillOpacity:1 });
        },
        onEachFeature: function(f, layer){
          var name = prop(f.properties, ['name','stop_name','NAME','station']);
          if(name) layer.bindTooltip(name, { direction:'top' });   // hover only
        }
      });
      updateStations();
    });
    map.on('zoomend', updateStations);

    // Fade neighborhoods, manage stations, and show the subway key when toggled.
    map.on('overlayadd', function(e){ if(e.name === N_SUB){ subwayOn = true; styleHoods(); updateStations(); if(subKeyCtl) subKeyCtl.addTo(map); } });
    map.on('overlayremove', function(e){ if(e.name === N_SUB){ subwayOn = false; styleHoods(); updateStations(); if(subKeyCtl) map.removeControl(subKeyCtl); } });

  }

  /* ── who is looking ──────────────────────────────────────────────────
     Tier comes from <html data-tier>, set by personalize.js.

     The parse is deliberately strict. `parseInt(x || '1') || 1` used to do
     this and it had two holes: tier 0 — a visitor the site hasn't recognised
     — is falsy, so `|| 1` promoted them to tier 1 and pinned the Friday venue
     for the public; and a missing attribute defaulted to the MOST permissive
     tier rather than the least. Anything unrecognised now falls to 3. */
  function sjTier(){
    var raw = document.documentElement.getAttribute('data-tier') || '';
    // 4, not 3. Once tier 4 existed, 3 stopped being the least permissive tier,
    // and an unrecognised value was quietly being shown the Friday venue.
    return /^[0-6]$/.test(raw) ? parseInt(raw, 10) : 4;
  }
  // The Friday welcome party is tiers 1–3, matching personalize.js and the
  // event cards. Tier 4 is Saturday only.
  function seesWelcome(){ return [1, 2, 3, 5, 6].indexOf(sjTier()) > -1; }
  // The Chinese Tuxedo pin: welcome-party guests, plus tier 6 for the rehearsal.
  function seesVenueFri(){ return seesWelcome() || sjTier() === 6; }

  var markerIndex = {};

  function drawPins(groups){
    var tier = sjTier();
    var seesFriday = seesVenueFri();
    PLACES.forEach(function(p){
      if (p.ev === 'friday' && !seesFriday) return;
      var note = (p.ev === 'friday' && !seesWelcome()) ? 'Friday \u00b7 the rehearsal dinner' : p.note;
      var color = (CAT[p.cat]||CAT.do).color;
      var group = groups[p.cat];
      if (group === null) return;            // this map doesn't show that category
      if (!group) group = groups.do;
      var icon = L.divIcon({
        className:'sjmap-pin',
        html:'<span class="dot" style="background:'+color+'"></span>',
        iconSize:[18,18], iconAnchor:[9,9]
      });
      var m = L.marker([p.lat, p.lng], {icon:icon}).addTo(group);
      // The name IS the link — no separate "open in maps" line to pad the bubble.
      var title = p.url
        ? '<a class="pop-name" href="'+p.url+'" target="_blank" rel="noopener">'+p.n+
          '<span class="pop-ext" aria-hidden="true">↗</span></a>'
        : '<b class="pop-name">'+p.n+'</b>';
      var body = '<div class="sjmap-pop">' +
        (p.img ? '<img class="pop-shot" src="'+p.img+'" alt="" loading="lazy" ' +
                 'onerror="this.remove()">' : '') + title +
        (note ? '<span class="pop-note">'+note+'</span>' : '') + '</div>';
      m.bindPopup(body);
      markerIndex[p.n] = { marker: m, place: p };
    });
  }

})();

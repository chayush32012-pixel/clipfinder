/*
  EDIT THIS FILE to change store details, products, prices and stock.

  Price:        a number in rupees for that pack, e.g. 72
  Blank price:  null, which shows "Price on request"
  Out of stock: add  inStock: false  to the product
  Search words: common spellings, separated by commas
*/

const STORE = {
  name: "Om Sai Food Grains",
  whatsapp: "919959999964",
  // Add more numbers to this list and they all appear in Contact.
  phones: ["+91 99599 99964"],
  // The map and Get Directions use this address too.
  address: ["Om Sai Food Grains", "Swamik Nagar, AS Rao Nagar", "Secunderabad, Telangana 500062, India"],
  // Set to false once the prices below are your real prices.
  samplePrices: true,
};

const kg = (size, price) => ({ label: size < 1 ? size * 1000 + " g" : size + " kg", size, unit: "kg", price });
const litre = (size, price) => ({ label: size + " L", size, unit: "litre", price });

const rice = (a, b, c, d) => [kg(1, a), kg(5, b), kg(10, c), kg(26, d)];
const dry = (a, b, c) => [kg(0.5, a), kg(1, b), kg(5, c)];
const oil = (a, b, c) => [litre(1, a), litre(5, b), litre(15, c)];

const PRODUCTS = [
  // Rice: 1, 5, 10, 26 kg
  { id: "sona", category: "Rice", name: "Sona Masoori Rice", te: "సోనా మసూరి బియ్యం", desc: "Light, medium-grain rice for everyday meals.", packs: rice(68, 330, 640, 1610), search: "sona masuri, sona masoori biyyam, sannabiyyam, sanna biyyam, raw rice, chawal, బియ్యం" },
  { id: "basmati", category: "Rice", name: "Basmati Rice", te: "బాస్మతి బియ్యం", desc: "Long, fragrant grains for biryani and pulao.", packs: rice(140, 680, 1330, 3380), search: "basmati biyyam, basumati, biryani rice, chawal" },
  { id: "brown", category: "Rice", name: "Brown Rice", te: "దంపుడు బియ్యం", desc: "Whole-grain rice with the bran kept on.", packs: rice(92, 445, 870, 2210), inStock: false, search: "dampudu biyyam, dampudu, unpolished rice, chawal" },
  { id: "idli", category: "Rice", name: "Idli Rice", te: "ఇడ్లీ బియ్యం", desc: "Parboiled rice for soft idli and crisp dosa.", packs: rice(56, 270, 525, 1325), search: "idli biyyam, idly rice, idly biyyam, dosa rice, uppudu biyyam, parboiled rice, boiled rice" },

  // Pulses: 500 g, 1 kg, 5 kg
  { id: "toor", category: "Pulses", name: "Toor Dal", te: "కంది పప్పు", desc: "Split pigeon peas for pappu and sambar.", packs: dry(84, 165, 810), search: "kandi pappu, kandhi pappu, tur dal, tuvar dal, arhar dal, pigeon pea" },
  { id: "moong", category: "Pulses", name: "Moong Dal", te: "పెసర పప్పు", desc: "Split yellow moong that cooks quickly.", packs: dry(68, 132, 645), search: "pesara pappu, pesarapappu, pesar pappu, mung dal, yellow moong" },
  { id: "urad", category: "Pulses", name: "Urad Dal", te: "మినప పప్పు", desc: "Skinned black gram for idli, dosa and vada.", packs: dry(74, 145, 710), search: "minapa pappu, minappappu, minapappu, minumulu, udad dal, black gram" },
  { id: "chana", category: "Pulses", name: "Chana Dal", te: "శనగ పప్పు", desc: "Split Bengal gram with a nutty bite.", packs: dry(52, 100, 490), search: "shanaga pappu, sanaga pappu, senaga pappu, channa dal, bengal gram" },
  { id: "masoor", category: "Pulses", name: "Masoor Dal", te: "ఎర్ర కంది పప్పు", desc: "Red lentils that turn soft and creamy.", packs: dry(52, 99, 485), search: "erra kandi pappu, erra pappu, masur dal, mysore pappu, red lentils" },
  { id: "greengram", category: "Pulses", name: "Green Gram", te: "పెసలు", desc: "Whole moong for pesarattu and sprouts.", packs: dry(66, 128, 625), search: "pesalu, pesallu, whole moong, green moong, mung beans, sabut moong" },
  { id: "chickpeas", category: "Pulses", name: "Chickpeas", te: "శనగలు", desc: "Whole chickpeas for curries and snacks.", packs: dry(65, 126, 615), search: "shanagalu, sanagalu, senagalu, chana, channa, chole, kabuli chana, chick peas" },

  // Grains: 500 g, 1 kg, 5 kg
  { id: "wheat", category: "Grains", name: "Wheat", te: "గోధుమలు", desc: "Whole wheat, ready to mill for fresh atta.", packs: dry(25, 48, 230), search: "godhumalu, godumalu, godhuma, gehu, gehun, atta" },
  { id: "jowar", category: "Grains", name: "Jowar", te: "జొన్నలు", desc: "Whole sorghum for rotis and sankati.", packs: dry(34, 65, 315), search: "jonnalu, jonna, jonnallu, juvar, jawar, sorghum" },
  { id: "bajra", category: "Grains", name: "Bajra", te: "సజ్జలు", desc: "Pearl millet with a deep, earthy taste.", packs: dry(26, 50, 240), search: "sajjalu, sajja, bajri, pearl millet" },
  { id: "ragi", category: "Grains", name: "Ragi", te: "రాగులు", desc: "Finger millet for malt, mudda and rotis.", packs: dry(30, 58, 280), search: "ragulu, raagulu, finger millet, nachni, mandua" },
  { id: "foxtail", category: "Grains", name: "Foxtail Millet", te: "కొర్రలు", desc: "Small golden millet, cooked just like rice.", packs: dry(null, null, null), search: "korralu, korra, kora, kangni, siridhanya, millets" },

  // Oils: 1, 5, 15 L
  { id: "groundnut", category: "Oils", name: "Groundnut Oil", te: "వేరుశనగ నూనె", desc: "Full-flavoured oil for frying and pickles.", packs: oil(185, 910, 2690), search: "verusanaga nune, verushanaga noone, palli nune, pallinune, peanut oil, ground nut" },
  { id: "sunflower", category: "Oils", name: "Sunflower Oil", te: "పొద్దుతిరుగుడు నూనె", desc: "Light, neutral oil for daily cooking.", packs: oil(150, 740, 2190), search: "poddutirugudu nune, proddutirugudu noone, poddu tirugudu, sun flower" },
  { id: "sesame", category: "Oils", name: "Sesame Oil", te: "నువ్వుల నూనె", desc: "Aromatic oil for pickles, podis and lamps.", packs: oil(340, 1670, 4950), search: "nuvvula nune, nuvvulanoone, nuvula nune, til oil, gingelly oil" },
  { id: "coconut", category: "Oils", name: "Coconut Oil", te: "కొబ్బరి నూనె", desc: "Clear oil with a gentle coconut aroma.", packs: oil(290, 1420, 4200), search: "kobbari nune, kobbarinoone, kobari nune, nariyal oil" },
];

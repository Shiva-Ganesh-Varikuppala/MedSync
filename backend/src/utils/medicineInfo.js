// Plain-language information for the medicines in the catalog: what it is for, how to take it, and what to watch for.
// General information only. It never replaces the doctor's own instructions on the prescription, and it gives no dose numbers.
// Each entry has English (en), Hindi (hi) and Telugu (te). The Hindi and Telugu text should be checked by a native speaker.
// Medicines are matched by the words in their name or generic name, so "Paracetamol 500" and "Acetaminophen" both find paracetamol.

const INFO = {
    paracetamol: {
        en: {
            purpose: "Relieves mild to moderate pain and brings down fever.",
            how: "Swallow with water, with or without food. Leave the gap between doses that your doctor or the label gives, and never take more than that.",
            watch: "Many cold and flu medicines also contain paracetamol, so check labels to avoid doubling up. Avoid heavy alcohol use. If too much is taken, get medical help straight away even if you feel well."
        },
        hi: {
            purpose: "हल्के से मध्यम दर्द में राहत देती है और बुखार उतारती है।",
            how: "पानी के साथ निगलें, खाने के साथ या बिना खाए। खुराकों के बीच उतना अंतर रखें जितना डॉक्टर या लेबल बताए, और उससे ज़्यादा कभी न लें।",
            watch: "सर्दी-ज़ुकाम की कई दवाओं में भी पैरासिटामोल होता है, इसलिए लेबल देखें ताकि दोगुनी मात्रा न हो जाए। ज़्यादा शराब से बचें। ज़्यादा ले ली हो तो ठीक महसूस करने पर भी तुरंत डॉक्टर से मिलें।"
        },
        te: {
            purpose: "తేలికపాటి నుండి మధ్యస్థ నొప్పిని తగ్గిస్తుంది మరియు జ్వరాన్ని తగ్గిస్తుంది.",
            how: "నీళ్లతో మింగండి, ఆహారంతో లేదా ఆహారం లేకుండా. డాక్టర్ లేదా లేబుల్ చెప్పిన వ్యవధిని మోతాదుల మధ్య పాటించండి, అంతకంటే ఎక్కువ ఎప్పుడూ తీసుకోకండి.",
            watch: "జలుబు, ఫ్లూ మందుల్లో చాలా వాటిలో కూడా పారాసిటమాల్ ఉంటుంది, కాబట్టి రెట్టింపు కాకుండా లేబుల్ చూడండి. ఎక్కువ మద్యం మానండి. ఎక్కువ తీసుకుంటే బాగానే ఉన్నా వెంటనే వైద్య సహాయం తీసుకోండి."
        }
    },
    amoxicillin: {
        en: {
            purpose: "An antibiotic used to treat certain bacterial infections.",
            how: "Take at evenly spaced times, with or without food. Finish the whole course even if you feel better, unless your doctor tells you to stop.",
            watch: "Tell your doctor if you are allergic to penicillin. Stop and get help at once for a rash, swelling of the face or lips, or trouble breathing. Severe or bloody diarrhoea also needs a doctor."
        },
        hi: {
            purpose: "कुछ बैक्टीरिया से होने वाले संक्रमणों के इलाज में काम आने वाली एंटीबायोटिक।",
            how: "बराबर अंतराल पर लें, खाने के साथ या बिना खाए। बेहतर महसूस होने पर भी पूरा कोर्स खत्म करें, जब तक डॉक्टर रोकने को न कहें।",
            watch: "अगर आपको पेनिसिलिन से एलर्जी है तो डॉक्टर को बताएँ। दाने, चेहरे या होंठों में सूजन, या साँस लेने में तकलीफ़ हो तो दवा रोककर तुरंत मदद लें। गंभीर या खूनी दस्त में भी डॉक्टर को दिखाएँ।"
        },
        te: {
            purpose: "కొన్ని బ్యాక్టీరియా ఇన్ఫెక్షన్లకు చికిత్స చేసే యాంటీబయాటిక్.",
            how: "సమాన వ్యవధుల్లో తీసుకోండి, ఆహారంతో లేదా లేకుండా. డాక్టర్ ఆపమని చెప్పే వరకు, బాగున్నా కోర్సు మొత్తం పూర్తి చేయండి.",
            watch: "మీకు పెన్సిలిన్ అలెర్జీ ఉంటే డాక్టర్‌కు చెప్పండి. దద్దుర్లు, ముఖం లేదా పెదవుల వాపు, లేదా శ్వాస ఇబ్బంది ఉంటే మందు ఆపి వెంటనే సహాయం తీసుకోండి. తీవ్రమైన లేదా రక్తంతో కూడిన విరేచనాలకు కూడా డాక్టర్‌ను కలవండి."
        }
    },
    ibuprofen: {
        en: {
            purpose: "Eases pain, swelling and fever.",
            how: "Take with or just after food or a glass of milk to protect your stomach. Use the smallest dose that works, for as short a time as possible.",
            watch: "Do not combine with other anti-inflammatory painkillers such as aspirin or diclofenac unless your doctor says so. Tell your doctor if you have stomach ulcers, kidney problems, asthma or high blood pressure, or if you are pregnant. Black stools or stomach pain need medical help."
        },
        hi: {
            purpose: "दर्द, सूजन और बुखार में आराम देती है।",
            how: "पेट की सुरक्षा के लिए खाने के साथ या खाने के तुरंत बाद, या एक गिलास दूध के साथ लें। जितनी कम खुराक से काम चले, उतने कम समय के लिए लें।",
            watch: "डॉक्टर के कहे बिना एस्पिरिन या डाइक्लोफेनाक जैसी दूसरी सूजन-रोधी दर्द की दवाओं के साथ न लें। पेट के अल्सर, किडनी की समस्या, दमा या उच्च रक्तचाप हो या गर्भावस्था हो तो डॉक्टर को बताएँ। काला मल या पेट दर्द हो तो डॉक्टर से मिलें।"
        },
        te: {
            purpose: "నొప్పి, వాపు మరియు జ్వరాన్ని తగ్గిస్తుంది.",
            how: "కడుపును కాపాడటానికి ఆహారంతో లేదా ఆహారం తిన్న వెంటనే, లేదా ఒక గ్లాసు పాలతో తీసుకోండి. పనిచేసే అతి తక్కువ మోతాదును, వీలైనంత తక్కువ కాలం వాడండి.",
            watch: "డాక్టర్ చెప్పకపోతే ఆస్పిరిన్ లేదా డైక్లోఫెనాక్ వంటి ఇతర వాపు నిరోధక నొప్పి మందులతో కలపకండి. కడుపు పుండ్లు, కిడ్నీ సమస్యలు, ఆస్తమా లేదా అధిక రక్తపోటు ఉంటే, లేదా గర్భవతి అయితే డాక్టర్‌కు చెప్పండి. నల్లని మలం లేదా కడుపు నొప్పి ఉంటే వైద్య సహాయం తీసుకోండి."
        }
    },
    azithromycin: {
        en: {
            purpose: "An antibiotic used to treat certain bacterial infections.",
            how: "Take at the same time each day, with or without food. Finish the whole course even if you feel better. Leave about 2 hours between this and antacids that contain aluminium or magnesium.",
            watch: "Tell your doctor if you have heart rhythm problems or liver problems. Get help for a fast or uneven heartbeat, a rash, or severe or lasting diarrhoea."
        },
        hi: {
            purpose: "कुछ बैक्टीरिया से होने वाले संक्रमणों के इलाज में काम आने वाली एंटीबायोटिक।",
            how: "रोज़ एक ही समय पर लें, खाने के साथ या बिना खाए। बेहतर महसूस होने पर भी पूरा कोर्स खत्म करें। एल्युमिनियम या मैग्नीशियम वाले एंटासिड से लगभग 2 घंटे का अंतर रखें।",
            watch: "हृदय की धड़कन या लिवर की समस्या हो तो डॉक्टर को बताएँ। तेज़ या अनियमित धड़कन, दाने, या गंभीर या लंबे समय तक चलने वाले दस्त हों तो मदद लें।"
        },
        te: {
            purpose: "కొన్ని బ్యాక్టీరియా ఇన్ఫెక్షన్లకు చికిత్స చేసే యాంటీబయాటిక్.",
            how: "ప్రతిరోజూ ఒకే సమయంలో తీసుకోండి, ఆహారంతో లేదా లేకుండా. బాగున్నా కోర్సు మొత్తం పూర్తి చేయండి. అల్యూమినియం లేదా మెగ్నీషియం ఉన్న యాంటాసిడ్‌లతో సుమారు 2 గంటల వ్యవధి ఉంచండి.",
            watch: "గుండె లయ సమస్యలు లేదా కాలేయ సమస్యలు ఉంటే డాక్టర్‌కు చెప్పండి. వేగంగా లేదా అసమానంగా గుండె కొట్టుకోవడం, దద్దుర్లు, లేదా తీవ్రమైన లేదా ఎక్కువ రోజులు ఉండే విరేచనాలు ఉంటే సహాయం తీసుకోండి."
        }
    },
    cetirizine: {
        en: {
            purpose: "Relieves allergy symptoms such as sneezing, runny nose, itchy eyes and itchy skin.",
            how: "Take once a day, with or without food. Many people find the evening easiest.",
            watch: "It can make you sleepy. Be careful driving or using machinery, and avoid alcohol. Tell your doctor if you have kidney problems or are pregnant or breastfeeding."
        },
        hi: {
            purpose: "छींक, बहती नाक, आँखों और त्वचा में खुजली जैसे एलर्जी के लक्षणों में राहत देती है।",
            how: "दिन में एक बार लें, खाने के साथ या बिना खाए। कई लोगों के लिए शाम को लेना आसान रहता है।",
            watch: "इससे नींद आ सकती है। गाड़ी चलाते या मशीन चलाते समय सावधान रहें और शराब से बचें। किडनी की समस्या हो या गर्भावस्था या स्तनपान हो तो डॉक्टर को बताएँ।"
        },
        te: {
            purpose: "తుమ్ములు, ముక్కు కారడం, కళ్లు మరియు చర్మం దురద వంటి అలెర్జీ లక్షణాలను తగ్గిస్తుంది.",
            how: "రోజుకు ఒకసారి తీసుకోండి, ఆహారంతో లేదా లేకుండా. చాలామందికి సాయంత్రం సౌకర్యంగా ఉంటుంది.",
            watch: "ఇది నిద్ర కలిగించవచ్చు. వాహనం నడిపేటప్పుడు లేదా యంత్రాలు వాడేటప్పుడు జాగ్రత్తగా ఉండండి, మద్యం మానండి. కిడ్నీ సమస్యలు ఉంటే లేదా గర్భవతి లేదా పాలిచ్చే తల్లి అయితే డాక్టర్‌కు చెప్పండి."
        }
    },
    omeprazole: {
        en: {
            purpose: "Reduces stomach acid. Used for heartburn, acid reflux and stomach ulcers.",
            how: "Swallow the capsule whole with water, about 30 minutes before a meal, usually breakfast. Do not crush or chew it.",
            watch: "Tell your doctor if your symptoms come back, or if you need it for more than a few weeks. Get help for black stools, vomiting blood, trouble swallowing or unexplained weight loss."
        },
        hi: {
            purpose: "पेट में अम्ल कम करती है। सीने की जलन, एसिड रिफ्लक्स और पेट के अल्सर में काम आती है।",
            how: "कैप्सूल को पानी के साथ पूरा निगलें, भोजन से लगभग 30 मिनट पहले, आमतौर पर नाश्ते से पहले। इसे कुचलें या चबाएँ नहीं।",
            watch: "लक्षण वापस आएँ या कुछ हफ़्तों से ज़्यादा दवा की ज़रूरत पड़े तो डॉक्टर को बताएँ। काला मल, खून की उल्टी, निगलने में तकलीफ़ या बिना कारण वज़न घटे तो मदद लें।"
        },
        te: {
            purpose: "కడుపులో ఆమ్లాన్ని తగ్గిస్తుంది. గుండెల్లో మంట, యాసిడ్ రిఫ్లక్స్ మరియు కడుపు పుండ్లకు వాడతారు.",
            how: "క్యాప్సూల్‌ను నీళ్లతో పూర్తిగా మింగండి, భోజనానికి సుమారు 30 నిమిషాల ముందు, సాధారణంగా అల్పాహారానికి ముందు. దానిని నలపకండి లేదా నమలకండి.",
            watch: "లక్షణాలు మళ్లీ వస్తే, లేదా కొన్ని వారాల కంటే ఎక్కువ అవసరమైతే డాక్టర్‌కు చెప్పండి. నల్లని మలం, రక్తం వాంతి, మింగడంలో ఇబ్బంది లేదా కారణం లేని బరువు తగ్గడం ఉంటే సహాయం తీసుకోండి."
        }
    },
    metformin: {
        en: {
            purpose: "Helps control blood sugar in type 2 diabetes.",
            how: "Take with or right after meals to reduce stomach upset. Take it at the same times every day.",
            watch: "Limit alcohol. Tell your doctor before any scan that uses contrast dye or before surgery, and if you have vomiting or diarrhoea that does not settle. Get help for unusual tiredness, fast breathing or muscle pain."
        },
        hi: {
            purpose: "टाइप 2 मधुमेह में रक्त शर्करा को नियंत्रित रखने में मदद करती है।",
            how: "पेट की गड़बड़ी कम करने के लिए खाने के साथ या खाने के तुरंत बाद लें। रोज़ एक ही समय पर लें।",
            watch: "शराब कम करें। कंट्रास्ट डाई वाली किसी भी स्कैन जाँच या सर्जरी से पहले डॉक्टर को बताएँ, और उल्टी या दस्त ठीक न हो रहे हों तो भी बताएँ। असामान्य थकान, तेज़ साँस या मांसपेशियों में दर्द हो तो मदद लें।"
        },
        te: {
            purpose: "టైప్ 2 మధుమేహంలో రక్తంలో చక్కెరను అదుపులో ఉంచడానికి సహాయపడుతుంది.",
            how: "కడుపు అసౌకర్యం తగ్గడానికి భోజనంతో లేదా భోజనం తిన్న వెంటనే తీసుకోండి. ప్రతిరోజూ ఒకే సమయాల్లో తీసుకోండి.",
            watch: "మద్యం తగ్గించండి. కాంట్రాస్ట్ డై వాడే ఏదైనా స్కాన్ లేదా శస్త్రచికిత్సకు ముందు, మరియు వాంతులు లేదా విరేచనాలు తగ్గకపోతే డాక్టర్‌కు చెప్పండి. అసాధారణ అలసట, వేగమైన శ్వాస లేదా కండరాల నొప్పి ఉంటే సహాయం తీసుకోండి."
        }
    },
    amlodipine: {
        en: {
            purpose: "Lowers high blood pressure and helps prevent chest pain.",
            how: "Take once a day at the same time, with or without food. Keep taking it even when you feel well, because high blood pressure often causes no symptoms.",
            watch: "It may cause swollen ankles, flushing, headache or tiredness. Do not stop suddenly without asking your doctor. Get help for chest pain that gets worse, or fainting."
        },
        hi: {
            purpose: "उच्च रक्तचाप को कम करती है और सीने के दर्द से बचाव में मदद करती है।",
            how: "दिन में एक बार, रोज़ एक ही समय पर लें, खाने के साथ या बिना खाए। ठीक महसूस होने पर भी लेते रहें, क्योंकि उच्च रक्तचाप में अक्सर कोई लक्षण नहीं होते।",
            watch: "इससे टखनों में सूजन, चेहरा लाल होना, सिरदर्द या थकान हो सकती है। डॉक्टर से पूछे बिना अचानक बंद न करें। सीने का दर्द बढ़े या बेहोशी आए तो मदद लें।"
        },
        te: {
            purpose: "అధిక రక్తపోటును తగ్గిస్తుంది మరియు ఛాతీ నొప్పిని నివారించడానికి సహాయపడుతుంది.",
            how: "రోజుకు ఒకసారి ఒకే సమయంలో తీసుకోండి, ఆహారంతో లేదా లేకుండా. బాగున్నా తీసుకోవడం కొనసాగించండి, ఎందుకంటే అధిక రక్తపోటులో తరచుగా లక్షణాలు ఉండవు.",
            watch: "ఇది చీలమండల వాపు, ముఖం ఎర్రబడటం, తలనొప్పి లేదా అలసట కలిగించవచ్చు. డాక్టర్‌ను అడగకుండా ఒక్కసారిగా ఆపకండి. ఛాతీ నొప్పి ఎక్కువైతే లేదా స్పృహ తప్పితే సహాయం తీసుకోండి."
        }
    },
    atorvastatin: {
        en: {
            purpose: "Lowers cholesterol and helps protect the heart and blood vessels.",
            how: "Take once a day at the same time, with or without food. Keep taking it even when you feel well.",
            watch: "Tell your doctor about unexplained muscle pain, weakness or dark urine. Avoid large amounts of grapefruit juice. Tell your doctor if you are pregnant or planning a pregnancy."
        },
        hi: {
            purpose: "कोलेस्ट्रॉल कम करती है और हृदय व रक्त नलिकाओं की रक्षा में मदद करती है।",
            how: "दिन में एक बार, रोज़ एक ही समय पर लें, खाने के साथ या बिना खाए। ठीक महसूस होने पर भी लेते रहें।",
            watch: "बिना कारण मांसपेशियों में दर्द, कमज़ोरी या गहरे रंग का पेशाब हो तो डॉक्टर को बताएँ। ज़्यादा मात्रा में चकोतरा (ग्रेपफ्रूट) का जूस न लें। गर्भवती हों या योजना हो तो डॉक्टर को बताएँ।"
        },
        te: {
            purpose: "కొలెస్ట్రాల్‌ను తగ్గిస్తుంది మరియు గుండె, రక్తనాళాలను కాపాడటానికి సహాయపడుతుంది.",
            how: "రోజుకు ఒకసారి ఒకే సమయంలో తీసుకోండి, ఆహారంతో లేదా లేకుండా. బాగున్నా తీసుకోవడం కొనసాగించండి.",
            watch: "కారణం లేని కండరాల నొప్పి, బలహీనత లేదా ముదురు రంగు మూత్రం ఉంటే డాక్టర్‌కు చెప్పండి. ఎక్కువ మొత్తంలో ద్రాక్షపండు (గ్రేప్‌ఫ్రూట్) రసం మానండి. గర్భవతి అయితే లేదా గర్భం కోసం ప్రయత్నిస్తుంటే డాక్టర్‌కు చెప్పండి."
        }
    },
    pantoprazole: {
        en: {
            purpose: "Reduces stomach acid. Used for heartburn, acid reflux and stomach ulcers.",
            how: "Swallow the tablet whole with water, about 30 to 60 minutes before a meal. Do not crush or chew it.",
            watch: "Tell your doctor if your symptoms come back, or if you need it for more than a few weeks. Get help for black stools, vomiting blood, trouble swallowing or unexplained weight loss."
        },
        hi: {
            purpose: "पेट में अम्ल कम करती है। सीने की जलन, एसिड रिफ्लक्स और पेट के अल्सर में काम आती है।",
            how: "गोली को पानी के साथ पूरा निगलें, भोजन से लगभग 30 से 60 मिनट पहले। इसे कुचलें या चबाएँ नहीं।",
            watch: "लक्षण वापस आएँ या कुछ हफ़्तों से ज़्यादा दवा की ज़रूरत पड़े तो डॉक्टर को बताएँ। काला मल, खून की उल्टी, निगलने में तकलीफ़ या बिना कारण वज़न घटे तो मदद लें।"
        },
        te: {
            purpose: "కడుపులో ఆమ్లాన్ని తగ్గిస్తుంది. గుండెల్లో మంట, యాసిడ్ రిఫ్లక్స్ మరియు కడుపు పుండ్లకు వాడతారు.",
            how: "మాత్రను నీళ్లతో పూర్తిగా మింగండి, భోజనానికి సుమారు 30 నుండి 60 నిమిషాల ముందు. దానిని నలపకండి లేదా నమలకండి.",
            watch: "లక్షణాలు మళ్లీ వస్తే, లేదా కొన్ని వారాల కంటే ఎక్కువ అవసరమైతే డాక్టర్‌కు చెప్పండి. నల్లని మలం, రక్తం వాంతి, మింగడంలో ఇబ్బంది లేదా కారణం లేని బరువు తగ్గడం ఉంటే సహాయం తీసుకోండి."
        }
    }
};

// Other names a medicine goes by.
const ALIASES = { acetaminophen: "paracetamol", crocin: "paracetamol", calpol: "paracetamol", brufen: "ibuprofen", zithromax: "azithromycin", norvasc: "amlodipine", lipitor: "atorvastatin", glucophage: "metformin", zyrtec: "cetirizine", prilosec: "omeprazole", protonix: "pantoprazole" };
const LANGS = ["en", "hi", "te"];

const words = (s) => String(s || "").toLowerCase().match(/[a-z]+/g) || [];

// The entry for a medicine, or null when the catalog has nothing for it.
function lookup(medicine) {
    for (const w of [...words(medicine.name), ...words(medicine.generic_name)]) {
        const key = INFO[w] ? w : ALIASES[w];
        if (key && INFO[key]) return INFO[key];
    }
    return null;
}

// { found, purpose, how, watch } in the asked language (English when the language is not offered).
function infoFor(medicine, lang) {
    const entry = lookup(medicine);
    if (!entry) return { found: false };
    const chosen = LANGS.includes(lang) ? lang : "en";
    return { found: true, lang: chosen, ...entry[chosen] };
}

module.exports = { infoFor, lookup, LANGS };

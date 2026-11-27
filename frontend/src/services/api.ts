import { Farm, Diagnosis, Disease, ChatMessage, WeatherData, ImageQualityResult, ExpertCase } from '../types';
import { analyzeImageLocally, LOCAL_DISEASE_PROFILES } from './localVision';

const API_BASE = 'http://localhost:8000/api';

const LOCAL_STORAGE_KEY = 'agrisathi_saved_diagnoses';

export function formatImageUrl(url?: string): string {
  if (!url) return '/assets/demo/leaf_tomato.jpg';
  if (url.startsWith('blob:') || url.startsWith('data:') || url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  if (url.startsWith('/uploads/')) {
    return `http://127.0.0.1:8000${url}`;
  }
  return url;
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => resolve('/assets/demo/leaf_tomato.jpg');
    reader.readAsDataURL(file);
  });
}

function saveLocalDiagnosis(diag: any) {
  try {
    if (diag.image_url) {
      diag.image_url = formatImageUrl(diag.image_url);
    }
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((item: any) => item.id !== diag.id);
    filtered.unshift(diag);
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(filtered.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}

function getLocalDiagnosis(id: number): Diagnosis | null {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const list = JSON.parse(raw);
    const found = list.find((item: any) => Number(item.id) === Number(id)) || null;
    if (found && found.image_url) {
      found.image_url = formatImageUrl(found.image_url);
    }
    return found;
  } catch {
    return null;
  }
}

function getAllLocalDiagnoses(): Diagnosis[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return list.map((item: any) => ({
      ...item,
      image_url: formatImageUrl(item.image_url)
    }));
  } catch {
    return [];
  }
}

function getSmartOfflineAssistantReply(text: string, language: string, sessionId: number): ChatMessage {
  const q = text.toLowerCase();
  let replyText = '';
  let title = 'ICAR Crop Advisory Guidelines';
  let url = 'https://icar.org.in';
  let followups: string[] = [];

  if (q.includes('chilli') || q.includes('pepper') || q.includes('mirch') || q.includes('मिर्च') || q.includes('मरोड़')) {
    title = 'Chilli Leaf Curl & Pest Advisory';
    url = 'https://iihr.res.in';
    if (language === 'hi') {
      replyText = '🌶️ **मिर्च में पत्ती मरोड़ एवं कीट नियंत्रण (ICAR-IIHR सलाह):**\n\n• **पत्तियां ऊपर मुड़ना:** थ्रिप्स और सफेद मक्खी के कारण होता है। डायफेंथियूरॉन 50% WP @ 1.2 ग्राम/लीटर का छिड़काव करें।\n• **पत्तियां नीचे मुड़ना:** माइट्स (मकड़ी) के कारण होता है। स्पाइरोमेसिफेन 22.9% SC @ 1.0 मिली/लीटर स्प्रे करें।\n• जैविक उपाय के रूप में नीम का तेल @ 3 मिली/लीटर और पीले चिपचिपे कार्ड लगाएं।';
      followups = ['नीम तेल का स्प्रे कैसे करें?', 'सफेद मक्खी को कैसे रोकें?'];
    } else {
      replyText = '🌶️ **Chilli Leaf Curl & Pest Management (ICAR-IIHR Advisory):**\n\n• **Upward curling:** Caused by thrips and whiteflies transmitting leaf curl virus. Spray Diafenthiuron 50% WP @ 1.2 g/L.\n• **Downward curling:** Caused by mites. Spray Spiromesifen 22.9% SC @ 1.0 ml/L.\n• Install yellow sticky traps and spray Neem oil 10,000 ppm @ 3 ml/L for organic suppression.';
      followups = ['What is Neem oil dosage?', 'How to control whiteflies?'];
    }
  } else if (q.includes('cotton') || q.includes('kapas') || q.includes('कपास') || q.includes('bollworm') || q.includes('सुंडी')) {
    title = 'Cotton Pink Bollworm Management';
    url = 'https://cicr.icar.gov.in';
    if (language === 'hi') {
      replyText = '🌿 **कपास में गुलाबी सुंडी नियंत्रण (ICAR-CICR सलाह):**\n\n• शुरुआती प्रकोप पर इमामेक्टिन बेंजोएट 5% SG @ 0.5 ग्राम/लीटर (100 ग्राम/एकड़) का छिड़काव करें।\n• गंभीर संक्रमण पर क्लोरैंट्रानिलिप्रोल 18.5% SC @ 0.3 मिली/लीटर का छिड़काव करें।\n• प्रति एकड़ 5-8 फेरोमोन ट्रैप लगाएं और अत्यधिक यूरिया देने से बचें।';
      followups = ['फेरोमोन ट्रैप कैसे लगाएं?', 'कपास में यूरिया की सही मात्रा?'];
    } else {
      replyText = '🌿 **Cotton Pink Bollworm Management (ICAR-CICR Advisory):**\n\n• At first sign of rosette flowers, spray Emamectin Benzoate 5% SG @ 0.5 g/L (100 g/acre).\n• For heavy boll attack, apply Chlorantraniliprole 18.5% SC @ 0.3 ml/L.\n• Install 5–8 pheromone traps per acre to track moth emergence.';
      followups = ['How many pheromone traps per acre?', 'When to spray Emamectin Benzoate?'];
    }
  } else if (q.includes('rice') || q.includes('paddy') || q.includes('dhan') || q.includes('धान') || q.includes('blast') || q.includes('झोंका')) {
    title = 'Rice Blast Disease Advisory';
    url = 'https://icar-nrri.in';
    if (language === 'hi') {
      replyText = '🌾 **धान में झोंका (Blast) रोग नियंत्रण (ICAR-NRRI सलाह):**\n\n• पत्ती पर नाव जैसे भूरे धब्बे दिखने पर ट्राइसाइक्लाजोल 75% WP @ 0.6 ग्राम/लीटर (120 ग्राम/एकड़) का छिड़काव करें।\n• बालियां निकलते समय एज़ोक्सीस्ट्रोबिन + डाइफेनोकोनाजोल @ 1 मिली/लीटर स्प्रे करें।\n• रोग दिखते ही यूरिया का छिड़काव रोक दें और खेत में 2-3 इंच पानी बनाए रखें।';
      followups = ['ट्राइसाइक्लाजोल कब दोहराएं?', 'क्या झोंका रोग में यूरिया डाल सकते हैं?'];
    } else {
      replyText = '🌾 **Rice Blast Disease Management (ICAR-NRRI Advisory):**\n\n• At appearance of spindle-shaped lesions, spray Tricyclazole 75% WP @ 0.6 g/L (120 g/acre).\n• At panicle emergence, apply Azoxystrobin + Difenoconazole @ 1.0 ml/L to prevent neck blast.\n• Immediately pause top-dressing urea and maintain 3–5 cm water depth.';
      followups = ['Can I spray urea during blast infection?', 'How to prevent neck blast?'];
    }
  } else if (q.includes('wheat') || q.includes('gehun') || q.includes('गेहूं') || q.includes('rust') || q.includes('रतुआ')) {
    title = 'Wheat Stripe Rust Management';
    url = 'https://iiwbr.icar.gov.in';
    if (language === 'hi') {
      replyText = '🌾 **गेहूं में पीला रतुआ नियंत्रण (ICAR-IIWBR सलाह):**\n\n• पत्तियों पर पीली धारियां या हल्दी जैसा पाउडर दिखने पर प्रोपिकोनाजोल 25% EC @ 1.0 मिली/लीटर या टेबुकोनाजोल @ 1.0 मिली/लीटर का छिड़काव करें।\n• यदि कोहरा और बादल बने रहें तो 15 दिन बाद दूसरा छिड़काव करें।';
      followups = ['गेहूं में पहली सिंचाई कब करें?', 'खरपतवार नियंत्रण कैसे करें?'];
    } else {
      replyText = '🌾 **Wheat Yellow Rust Management (ICAR-IIWBR Advisory):**\n\n• Spray Propiconazole 25% EC @ 1.0 ml/L (200 ml/acre) at first sign of yellow pustules.\n• Repeat spray after 15 days if cool, foggy weather persists.';
      followups = ['When to irrigate wheat?', 'How to manage Phalaris minor?'];
    }
  } else if (q.includes('fertilizer') || q.includes('urea') || q.includes('dap') || q.includes('npk') || q.includes('खाद') || q.includes('उर्वरक')) {
    title = 'Integrated Nutrient Management Guidelines';
    url = 'https://iari.res.in';
    if (language === 'hi') {
      replyText = '🧪 **संतुलित खाद एवं पोषण प्रबंधन (ICAR-IARI सलाह):**\n\n• **बुवाई के समय:** संपूर्ण डीएपी, पोटाश और 1/3 यूरिया खेत में डालें।\n• **यूरिया का विभाजन:** बाकी यूरिया को दो बार में दें—शाखाएं बनते समय और फूल आने से पहले।\n• **पर्णीय पोषण:** वानस्पतिक बढ़वार में 19:19:19 घुलनशील खाद @ 5 ग्राम/लीटर का स्प्रे करें।';
      followups = ['डीएपी और यूरिया का सही अनुपात?', 'एनपीके 19:19:19 का स्प्रे कब करें?'];
    } else {
      replyText = '🧪 **Balanced Crop Nutrition Protocol (ICAR-IARI Advisory):**\n\n• **At Sowing (Basal):** Apply full DAP, Potash, and 1/3rd Urea below seed row.\n• **Split Nitrogen:** Top-dress remaining 2/3rd Urea in two splits (vegetative & pre-flowering).\n• **Foliar Spray:** Apply water-soluble NPK 19:19:19 @ 5.0 g/L for quick green vigor.';
      followups = ['What is the correct ratio of DAP to urea?', 'When to apply NPK 19:19:19?'];
    }
  } else if (q.includes('rain') || q.includes('monsoon') || q.includes('barish') || q.includes('बारिश') || q.includes('मौसम')) {
    title = 'Post-Monsoon Disease Risk Management';
    url = 'https://icar.org.in';
    if (language === 'hi') {
      replyText = '🌧️ **भारी बारिश के बाद फसल सुरक्षा (ICAR मौसम सलाह):**\n\n• सबसे पहले मेड़ों की नालियां खोलकर खेत से रुका हुआ पानी निकालें।\n• पत्तियां सूखते ही सुरक्षात्मक स्प्रे के रूप में कॉपर ऑक्सीक्लोराइड @ 2.5 ग्राम/लीटर या मैंकोजेब @ 2.0 ग्राम/लीटर का छिड़काव करें।\n• जब तक मिट्टी से नमी कम न हो जाए, यूरिया न डालें।';
      followups = ['बारिश के बाद कौन सा फफूंदनाशी डालें?', 'जड़ सड़न से कैसे बचाएं?'];
    } else {
      replyText = '🌧️ **Post-Rainfield Care Advisory (ICAR Agromet Advisory):**\n\n• Immediately clear drainage furrows to let pooled water drain out.\n• As soon as leaves dry, apply a contact protective fungicide like Copper Oxychloride @ 2.5 g/L or Mancozeb @ 2.0 g/L.\n• Hold off top-dressing nitrogen until root zone aerates.';
      followups = ['Which fungicide is safest after rain?', 'How to prevent root rot?'];
    }
  } else if (q.includes('yellow') || q.includes('पीली') || q.includes('पीला')) {
    title = 'Foliage Chlorosis Management';
    url = 'https://iari.res.in';
    if (language === 'hi') {
      replyText = '🍃 **पत्तियों का पीला पड़ना (क्लोरोसिस) — समाधान (ICAR सलाह):**\n\n1. **निचली पत्तियां पीली:** नाइट्रोजन की कमी दर्शाता है। एनपीके 19:19:19 @ 5 ग्राम/लीटर का पर्णीय स्प्रे करें।\n2. **जलभराव:** जड़ें दम घुटने से पत्तियां पीली पड़ती हैं; खेत से पानी निकालें।\n3. **ऊपरी नई पत्तियां पीली:** जिंक या लोहे की कमी हो सकती है; चिलेटेड जिंक @ 1 ग्राम/लीटर स्प्रे करें।';
      followups = ['एनपीके 19:19:19 का स्प्रे कैसे करें?', 'जिंक की कमी कैसे ठीक करें?'];
    } else {
      replyText = '🍃 **Yellowing Leaves (Chlorosis) Diagnosis (ICAR Guidelines):**\n\n1. **Basal lower leaves yellow:** Nitrogen deficiency; apply foliar NPK 19:19:19 @ 5.0 g/L.\n2. **Waterlogged soil:** Roots lack oxygen; open drainage furrows immediately.\n3. **Top young leaves yellow:** Micronutrient deficiency; spray Chelated Zinc (Zn-EDTA 12%) @ 1.0 g/L.';
      followups = ['How to apply NPK 19:19:19?', 'How to treat zinc deficiency?'];
    }
  } else if (q.includes('pest') || q.includes('insect') || q.includes('keeda') || q.includes('कीट') || q.includes('कीड़ा') || q.includes('दवा')) {
    title = 'Integrated Pest Management Protocol';
    url = 'https://ncipm.icar.gov.in';
    if (language === 'hi') {
      replyText = '🐛 **कीट नियंत्रण एवं दवा की सही खुराक (ICAR सलाह):**\n\n• **रस चूसक कीड़े (माहू, थ्रिप्स, सफेद मक्खी):** इमिडाक्लोप्रिड 17.8% SL @ 0.5 मिली/लीटर या नीम तेल 10,000 ppm @ 3 मिली/लीटर स्प्रे करें।\n• **सुंडी व छेदक कीट:** इमामेक्टिन बेंजोएट 5% SG @ 0.5 ग्राम/लीटर का छिड़काव करें।';
      followups = ['दवा छिड़कते समय क्या सावधानियां रखें?', 'नीम तेल किस-किस कीड़े पर काम करता है?'];
    } else {
      replyText = '🐛 **Pest Management & Chemical Dosage (ICAR Advisory):**\n\n• **Sucking Pests (Aphids, Thrips, Whiteflies):** Spray Imidacloprid 17.8% SL @ 0.5 ml/L or Neem oil 10,000 ppm @ 3 ml/L.\n• **Caterpillars & Borers:** Apply Emamectin Benzoate 5% SG @ 0.5 g/L.';
      followups = ['What safety precautions are needed during spraying?', 'Which pests does Neem oil repel?'];
    }
  } else if (q.includes('organic') || q.includes('jaivik') || q.includes('जैविक') || q.includes('neem')) {
    title = 'Organic Farming & Bio-pesticides';
    url = 'https://icar.org.in';
    if (language === 'hi') {
      replyText = '🌿 **जैविक फसल सुरक्षा उपाय (ICAR जैविक कृषि सलाह):**\n\n• **नीम का तेल:** 10,000 ppm @ 3 मिली/लीटर पानी में मिलाकर स्प्रे करें।\n• **ट्राइकोडर्मा विरिडी:** जड़ सड़न व फफूंद से बचाव के लिए 5 ग्राम प्रति किग्रा बीज उपचारित करें।\n• **जीवामृत:** मिट्टी की उर्वरता और सूक्ष्मजीवों को बढ़ाने के लिए सिंचाई के साथ दें।';
      followups = ['ट्राइकोडर्मा से बीज उपचार कैसे करें?', 'जीवामृत कैसे बनाएं?'];
    } else {
      replyText = '🌿 **Organic Crop Protection (ICAR Guidelines):**\n\n• **Neem Oil 10,000 ppm:** Spray @ 3 ml/L mixed with mild surfactant against sucking insects.\n• **Trichoderma viride:** Use @ 5 g/kg seed treatment against soil-borne pathogens.\n• **Jeevamrut:** Apply with irrigation water to enrich beneficial soil microbes.';
      followups = ['How to prepare Trichoderma seed treatment?', 'How to make Jeevamrut?'];
    }
  } else {
    title = 'AgriSathi AI Agricultural Companion';
    url = 'https://icar.org.in';
    if (language === 'hi') {
      replyText = '🙏 **नमस्ते! मैं आपका एग्रीसाथी कृषि सहायक हूँ।**\n\nआप अपनी फसल (टमाटर, आलू, धान, कपास, मिर्च, सोयाबीन, गेहूं आदि) की बीमारी, कीड़े, खाद, दवा या मौसम संबंधी प्रश्न पूछ सकते हैं या पत्ती की फोटो स्कैन कर सकते हैं।\n\n👉 **बताएं:** आपकी फसल कौन सी है और क्या समस्या आ रही है?';
      followups = ['मिर्च में पत्ती मरोड़ का इलाज', 'कपास में गुलाबी सुंडी का नियंत्रण', 'धान में झोंका रोग का उपचार'];
    } else {
      replyText = '🙏 **Hello! I am your AgriSathi agricultural companion.**\n\nI provide verified ICAR/KVK guidance on crop diseases, pest controls, fertilizers, and weather advisories across Tomato, Potato, Rice, Cotton, Chilli, Soybean, Wheat, and more.\n\n👉 **How can I help:** Which crop are you growing and what symptoms have you observed?';
      followups = ['How to cure chilli leaf curl?', 'How to control cotton pink bollworm?', 'Rice blast disease treatment'];
    }
  }

  return {
    id: Date.now(),
    session_id: sessionId,
    sender: 'assistant',
    text: replyText,
    sources: [{ title, organization: 'ICAR - Indian Council of Agricultural Research', url }],
    suggested_followups: followups,
    created_at: new Date().toISOString()
  };
}

export const api = {
  // Demo Login
  demoLogin: async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/demo-login`, { method: 'POST' });
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }
    return {
      user_id: 1,
      full_name: 'Ramesh Kumar',
      email: 'ramesh.farmer@agrisathi.org',
      role: 'farmer',
      preferred_language: 'en'
    };
  },

  // Check Quality
  checkQuality: async (file: File): Promise<ImageQualityResult> => {
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch(`${API_BASE}/diagnosis/quality-check`, {
        method: 'POST',
        body: formData
      });
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }
    return {
      is_valid: true,
      message: 'Image quality is good for AI diagnosis.',
      message_hi: 'एआई निदान के लिए तस्वीर की गुणवत्ता अच्छी है।',
      resolution_ok: true,
      brightness_ok: true,
      blur_ok: true,
      suggestions: [],
      suggestions_hi: []
    };
  },

  // Diagnose Image
  diagnoseImage: async (file: File, farmId?: number, farmCrop?: string): Promise<any> => {
    const dataUrl = await fileToDataUrl(file);
    const formData = new FormData();
    formData.append('file', file);
    if (farmId) formData.append('farm_id', farmId.toString());
    if (farmCrop) formData.append('farm_crop', farmCrop);

    try {
      const res = await fetch(`${API_BASE}/diagnosis/image`, {
        method: 'POST',
        body: formData
      });
      if (res.ok) {
        const data = await res.json();
        // Keep crisp user data URL or format server upload URL
        data.image_url = data.image_url ? formatImageUrl(data.image_url) : dataUrl;
        saveLocalDiagnosis(data);
        return data;
      }
    } catch {
      // Fallback for offline demo
    }

    // High fidelity client-side Computer Vision analysis on uploaded image
    const profile = await analyzeImageLocally(file, farmCrop);
    const newId = Date.now();
    const localResult = {
      quality_failed: false,
      diagnosis_id: newId,
      id: newId,
      crop: profile.crop,
      crop_hi: profile.crop_hi,
      possible_disease: profile.possible_disease,
      disease_name_hi: profile.disease_name_hi,
      confidence: profile.confidence,
      severity: profile.severity,
      summary: `Analysis indicates symptoms characteristic of ${profile.possible_disease}.`,
      summary_hi: `विश्लेषण से पता चलता है कि यह ${profile.disease_name_hi || profile.possible_disease} के विशिष्ट लक्षण हैं।`,
      observed_symptoms: profile.observed_symptoms,
      evidence_reason: profile.evidence_reason,
      immediate_actions: profile.immediate_actions,
      immediate_actions_hi: profile.immediate_actions_hi,
      prevention: profile.prevention,
      prevention_hi: profile.prevention_hi,
      monitoring: profile.monitoring,
      monitoring_hi: profile.monitoring_hi,
      differential_diagnosis: profile.differential_diagnosis,
      warnings: profile.warnings,
      sources: profile.sources,
      weather_context: {
        temperature: 28.5,
        humidity: 82.0,
        rain_probability: 65.0,
        risk_note: 'Recent rainfall + high humidity may increase the risk of fungal disease.'
      },
      image_url: dataUrl,
      created_at: new Date().toISOString()
    };

    saveLocalDiagnosis(localResult);
    return localResult;
  },

  // Get Diagnosis Detail
  getDiagnosis: async (id: number): Promise<Diagnosis> => {
    const localMatch = getLocalDiagnosis(id);
    if (localMatch) return localMatch;

    try {
      const res = await fetch(`${API_BASE}/diagnosis/${id}`);
      if (res.ok) {
        const serverData = await res.json();
        if (serverData.image_url) {
          serverData.image_url = formatImageUrl(serverData.image_url);
        }
        saveLocalDiagnosis(serverData);
        return serverData;
      }
    } catch {
      // Fallback
    }

    // Default Tomato Early Blight fallback if record not found
    return localMatch || {
      id: id,
      crop: 'Tomato',
      possible_disease: 'Early Blight (Alternaria solani)',
      disease_name_hi: 'अगेती झुलसा (अर्ली ब्लाइट)',
      confidence: 0.91,
      severity: 'Moderate',
      summary: 'Analysis indicates symptoms characteristic of Early Blight (Alternaria solani).',
      summary_hi: 'विश्लेषण से पता चलता है कि यह अगेती झुलसा (Alternaria solani) के लक्षण हैं।',
      observed_symptoms: [
        'Target-board concentric dark brown rings on lower leaves',
        'Chlorotic yellow halo surrounding necrotic leaf spots',
        'Early foliage curling with localized stem lesions'
      ],
      evidence_reason: 'Concentric dark brown circular spots with yellow borders observed primarily on lower canopy foliage.',
      immediate_actions: [
        'Hand-prune heavily spotted lower leaves and dispose away from the plot.',
        'Switch to drip irrigation to keep leaf canopies dry.',
        'Apply organic bio-fungicide (Trichoderma harzianum @ 5g/L) or Mancozeb 75% WP (2g/L).'
      ],
      immediate_actions_hi: [
        'गंभीर रूप से प्रभावित निचली पत्तियों को तुरंत काटकर खेत से दूर नष्ट करें।',
        'ड्रिप सिंचाई अपनाएं ताकि पत्तियां सूखी रहें।',
        'ट्राइकोडर्मा हरजिएनम (5 ग्राम/लीटर) या मैंकोजेब 75% WP (2 ग्राम/लीटर) का छिड़काव करें।'
      ],
      prevention: [
        'Stake plants to keep foliage off bare ground.',
        'Apply 2-inch organic straw mulch around plant base.',
        'Rotate solanaceous crops with legumes or maize every season.'
      ],
      prevention_hi: [
        'पौधों को डंडों से सहारा दें ताकि पत्तियां जमीन से ऊपर रहें।',
        'पौधों के आधार पर पुआल की 2 इंच मल्चिंग करें।'
      ],
      monitoring: [
        'Inspect leaf undersides every 3 days after rain or heavy morning dew.',
        'Check neighboring tomato rows for spot expansion.'
      ],
      monitoring_hi: [
        'बारिश या ओस के बाद हर 3 दिन में निचली पत्तियों की जांच करें।'
      ],
      differential_diagnosis: [
        { disease: 'Early Blight', disease_hi: 'अर्ली ब्लाइट', probability: 78 },
        { disease: 'Septoria Leaf Spot', disease_hi: 'सेप्टोरिया लीफ स्पॉट', probability: 14 },
        { disease: 'Nutrient / Nitrogen Stress', disease_hi: 'नाइट्रोजन की कमी', probability: 8 }
      ],
      warnings: [
        'Do not compost pruned infected leaves as fungal spores survive in compost.',
        'Avoid spraying chemical fungicides during full noon sunlight.'
      ],
      sources: [
        {
          title: 'Tomato Early Blight Diagnostic Bulletin',
          organization: 'ICAR - Indian Institute of Vegetable Research (IIVR)',
          url: 'https://iivr.icar.gov.in/crop-protection/tomato-early-blight'
        }
      ],
      weather_context: {
        temperature: 28.5,
        humidity: 82.0,
        rain_probability: 65.0,
        risk_note: 'Recent rainfall + high humidity may increase the risk of fungal disease.'
      },
      expert_reviewed: true,
      expert_status: 'reviewed',
      image_url: '/assets/demo/leaf_tomato.jpg',
      created_at: new Date().toISOString(),
      expert_reviews: [
        {
          expert_name: 'Dr. Arvind Sharma (Senior Agronomist)',
          organization: 'Krishi Vigyan Kendra (KVK)',
          status: 'confirmed',
          confirmed_disease: 'Early Blight',
          notes: 'Confirmed Alternaria solani based on concentric rings. Follow-up treatment with Trichoderma shows clear containment after 7 days.',
          prescription: 'Continue drip irrigation. Repeat Trichoderma bio-spray after 10 days if high humidity persists.',
          reviewed_at: '2026-09-23T01:30:00Z'
        }
      ]
    };
  },

  // List Diagnoses
  getDiagnoses: async (crop?: string, disease?: string): Promise<Diagnosis[]> => {
    let serverResults: Diagnosis[] = [];
    try {
      const params = new URLSearchParams();
      if (crop) params.append('crop', crop);
      if (disease) params.append('disease', disease);
      const res = await fetch(`${API_BASE}/diagnoses?${params.toString()}`);
      if (res.ok) serverResults = await res.json();
    } catch {
      // Fallback
    }

    const localList = getAllLocalDiagnoses();
    if (serverResults.length > 0) {
      return [...localList, ...serverResults];
    }

    return [
      ...localList,
      {
        id: 1,
        crop: 'Tomato',
        possible_disease: 'Early Blight',
        disease_name_hi: 'अगेती झुलसा (अर्ली ब्लाइट)',
        confidence: 0.91,
        severity: 'Moderate',
        observed_symptoms: ['Concentric brown spots on lower leaves'],
        immediate_actions: ['Prune diseased leaves', 'Spray Trichoderma'],
        immediate_actions_hi: ['पत्तियां हटाएं', 'ट्राइकोडर्मा छिड़कें'],
        prevention: ['Stake plants'],
        prevention_hi: ['सहारा दें'],
        monitoring: ['Check undersides'],
        monitoring_hi: ['निगरानी करें'],
        differential_diagnosis: [],
        warnings: [],
        sources: [],
        expert_status: 'reviewed',
        image_url: '/assets/demo/leaf_tomato.jpg',
        created_at: '2026-09-23T01:00:00Z'
      },
      {
        id: 2,
        crop: 'Potato',
        possible_disease: 'Late Blight',
        disease_name_hi: 'पछेती झुलसा (लेट ब्लाइट)',
        confidence: 0.88,
        severity: 'Severe',
        observed_symptoms: ['Water-soaked lesions'],
        immediate_actions: ['Halt overhead watering', 'Spray Cymoxanil + Mancozeb'],
        immediate_actions_hi: ['सिंचाई रोकें', 'दवा छिड़कें'],
        prevention: ['Certified seed'],
        prevention_hi: ['प्रमाणित बीज'],
        monitoring: ['Inspect fog periods'],
        monitoring_hi: ['कोहरे पर नजर'],
        differential_diagnosis: [],
        warnings: [],
        sources: [],
        expert_status: 'none',
        image_url: '/assets/demo/leaf_potato.jpg',
        created_at: '2026-09-22T14:30:00Z'
      },
      {
        id: 3,
        crop: 'Rice',
        possible_disease: 'Rice Blast',
        disease_name_hi: 'धान का झोंका रोग (ब्लास्ट)',
        confidence: 0.85,
        severity: 'Moderate',
        observed_symptoms: ['Spindle-shaped lesions'],
        immediate_actions: ['Stop nitrogen', 'Apply Tricyclazole'],
        immediate_actions_hi: ['यूरिया रोकें', 'दवा छिड़कें'],
        prevention: ['Potassium balance'],
        prevention_hi: ['संतुलित खाद'],
        monitoring: ['Daily scout'],
        monitoring_hi: ['रोजाना जांच'],
        differential_diagnosis: [],
        warnings: [],
        sources: [],
        expert_status: 'pending',
        image_url: '/assets/demo/leaf_rice.jpg',
        created_at: '2026-09-21T09:15:00Z'
      },
      {
        id: 4,
        crop: 'Soybean',
        possible_disease: 'Frogeye Leaf Spot (Cercospora sojina)',
        disease_name_hi: 'सोयाबीन — मेंढक आँख जैसा धब्बा रोग',
        confidence: 0.94,
        severity: 'Moderate',
        observed_symptoms: ['Circular spots with tan centers and dark reddish borders'],
        immediate_actions: ['Spray Pyraclostrobin 20% WG @ 1g/L', 'Ensure drainage'],
        immediate_actions_hi: ['पायराक्लोस्ट्रोबिन (1 ग्राम/लीटर) छिड़कें', 'जल निकासी रखें'],
        prevention: ['Crop rotation', 'Certified seed'],
        prevention_hi: ['फसल चक्र अपनाएं', 'प्रमाणित बीज'],
        monitoring: ['Inspect lower leaves'],
        monitoring_hi: ['निचली पत्तियों की जांच'],
        differential_diagnosis: [],
        warnings: [],
        sources: [],
        expert_status: 'reviewed',
        image_url: '/assets/demo/leaf_soybean_frogeye_spot.jpg',
        created_at: '2026-09-18T10:00:00Z'
      },
      {
        id: 5,
        crop: 'Soybean',
        possible_disease: 'Target Spot & Leaf Blight',
        disease_name_hi: 'सोयाबीन — टारगेट स्पॉट / पर्ण अंगमारी',
        confidence: 0.92,
        severity: 'Moderate',
        observed_symptoms: ['Concentric circular target rings with chlorotic yellow halo'],
        immediate_actions: ['Spray Fluxapyroxad + Pyraclostrobin', 'Avoid overhead splash'],
        immediate_actions_hi: ['फ्लक्सापायरोक्साड + पायराक्लोस्ट्रोबिन छिड़कें', 'फव्वारा सिंचाई न करें'],
        prevention: ['Deep summer ploughing'],
        prevention_hi: ['ग्रीष्मकालीन गहरी जुताई करें'],
        monitoring: ['Weekly field scout'],
        monitoring_hi: ['साप्ताहिक निरीक्षण करें'],
        differential_diagnosis: [],
        warnings: [],
        sources: [],
        expert_status: 'reviewed',
        image_url: '/assets/demo/leaf_soybean_target_spot.jpg',
        created_at: '2026-09-15T11:20:00Z'
      }
    ];
  },

  // Feedback
  submitFeedback: async (diagnosisId: number, isHelpful: boolean, accuracy: string, comments?: string) => {
    try {
      const res = await fetch(`${API_BASE}/diagnosis/${diagnosisId}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ diagnosis_id: diagnosisId, is_helpful: isHelpful, prediction_accuracy: accuracy, comments })
      });
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }
    return { status: 'Feedback saved' };
  },


  // Chat
  sendMessage: async (text: string, language: string = 'en', sessionId?: number): Promise<ChatMessage> => {
    try {
      const res = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language, session_id: sessionId })
      });
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }

    return getSmartOfflineAssistantReply(text, language, sessionId || 1);
  },

  // Weather
  getWeather: async (locationOrOptions?: string | { location?: string; lat?: number; lon?: number }): Promise<WeatherData> => {
    try {
      const searchParams = new URLSearchParams();
      if (typeof locationOrOptions === 'string') {
        if (locationOrOptions) searchParams.append('location', locationOrOptions);
      } else if (locationOrOptions) {
        if (locationOrOptions.location) searchParams.append('location', locationOrOptions.location);
        if (locationOrOptions.lat !== undefined) searchParams.append('lat', locationOrOptions.lat.toString());
        if (locationOrOptions.lon !== undefined) searchParams.append('lon', locationOrOptions.lon.toString());
      }
      const qs = searchParams.toString() ? `?${searchParams.toString()}` : '';
      const res = await fetch(`${API_BASE}/weather${qs}`);
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }

    const locString = typeof locationOrOptions === 'string'
      ? (locationOrOptions || 'Madhya Pradesh, India')
      : (locationOrOptions?.location || 'Madhya Pradesh, India');

    return {
      location: locString,
      temperature: 28.5,
      humidity: 82.0,
      rain_probability: 65.0,
      wind_speed: 12.4,
      condition: 'Scattered Showers & High Humidity',
      disease_risk_alert: 'High relative humidity (82%) and warm temperatures (28.5°C) elevate foliar fungal pathogen risk (Early Blight, Downy Mildew). Ensure rapid drainage.',
      disease_risk_alert_hi: '82% उच्च आर्द्रता और 28.5°C तापमान फफूंद बीजाणुओं (अगेती झुलसा, डाउनी मिल्ड्यू) के लिए अनुकूल है। खेत में जलजमाव न होने दें।',
      forecast_data: [
        { day: 'Today', date: '23 Sep', temp: 28.5, humidity: 82, rain_prob: 65, condition: 'Scattered Showers' },
        { day: 'Tomorrow', date: '24 Sep', temp: 27.0, humidity: 88, rain_prob: 80, condition: 'Overcast Rain' },
        { day: 'Thu', date: '25 Sep', temp: 29.2, humidity: 75, rain_prob: 35, condition: 'Partly Cloudy' },
        { day: 'Fri', date: '26 Sep', temp: 31.0, humidity: 68, rain_prob: 15, condition: 'Sunny Intervals' },
        { day: 'Sat', date: '27 Sep', temp: 26.5, humidity: 85, rain_prob: 70, condition: 'Thunderstorms' }
      ]
    };
  },

  // Farms
  getFarms: async (): Promise<Farm[]> => {
    try {
      const res = await fetch(`${API_BASE}/farms`);
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }

    return [
      {
        id: 1,
        user_id: 1,
        name: 'Ramesh Organic Farm',
        location: 'Bhopal, Madhya Pradesh',
        area_acres: 2.5,
        current_crop: 'Tomato',
        crop_variety: 'Pusa Ruby',
        crop_stage: 'Flowering',
        sowing_date: '15 Aug 2026',
        irrigation_type: 'Drip Irrigation',
        created_at: '2026-08-15T00:00:00Z'
      },
      {
        id: 2,
        user_id: 1,
        name: 'Narmada Valley Field',
        location: 'Hoshangabad, Madhya Pradesh',
        area_acres: 4.0,
        current_crop: 'Rice',
        crop_variety: 'Basmati Pusa 1121',
        crop_stage: 'Vegetative',
        sowing_date: '05 Jul 2026',
        irrigation_type: 'Furrow / Canal',
        created_at: '2026-07-05T00:00:00Z'
      }
    ];
  },

  createFarm: async (data: Partial<Farm>): Promise<Farm> => {
    try {
      const res = await fetch(`${API_BASE}/farms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }

    return {
      id: Date.now(),
      user_id: 1,
      name: data.name || 'New Farm',
      location: data.location || 'India',
      area_acres: data.area_acres || 2.0,
      current_crop: data.current_crop || 'Tomato',
      crop_stage: data.crop_stage || 'Vegetative',
      irrigation_type: data.irrigation_type || 'Drip Irrigation',
      created_at: new Date().toISOString()
    };
  },

  // Disease Library
  getDiseases: async (crop?: string, q?: string): Promise<Disease[]> => {
    try {
      const params = new URLSearchParams();
      if (crop) params.append('crop', crop);
      if (q) params.append('q', q);
      const res = await fetch(`${API_BASE}/diseases?${params.toString()}`);
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }

    return [
      {
        id: 1,
        crop: 'Tomato',
        name: 'Early Blight',
        name_hi: 'अगेती झुलसा (अर्ली ब्लाइट)',
        pathogen_type: 'Fungus',
        scientific_name: 'Alternaria solani',
        severity_level: 'Moderate',
        symptoms: ['Target-board brown circular concentric rings on lower leaves', 'Yellow halo around spots'],
        symptoms_hi: ['निचली पत्तियों पर गोल कत्थई छल्लेदार धब्बे', 'धब्बों के चारों ओर पीला घेरा'],
        prevention: ['Plant staking', 'Straw mulching', 'Crop rotation'],
        prevention_hi: ['पौधों को सहारा दें', 'मल्चिंग करें', 'फसल चक्र अपनाएं'],
        image_url: '/assets/demo/leaf_tomato.jpg'
      },
      {
        id: 2,
        crop: 'Potato',
        name: 'Late Blight',
        name_hi: 'पछेती झुलसा (लेट ब्लाइट)',
        pathogen_type: 'Fungus / Oomycete',
        scientific_name: 'Phytophthora infestans',
        severity_level: 'Severe',
        symptoms: ['Water-soaked dark lesions', 'White downy mildew on underside in fog'],
        symptoms_hi: ['पानी से भीगे भूरे धब्बे', 'पत्ती के नीचे सफेद फफूंद'],
        prevention: ['Certified seed tubers', 'Field drainage'],
        prevention_hi: ['प्रमाणित बीज', 'जल निकासी नालियां'],
        image_url: '/assets/demo/leaf_potato.jpg'
      },
      {
        id: 3,
        crop: 'Rice',
        name: 'Rice Blast',
        name_hi: 'धान का झोंका रोग (ब्लास्ट)',
        pathogen_type: 'Fungus',
        scientific_name: 'Magnaporthe oryzae',
        severity_level: 'Moderate',
        symptoms: ['Diamond / spindle shaped lesions with gray center and reddish margin', 'Neck rot in panicles'],
        symptoms_hi: ['नाव के आकार के धब्बे (केंद्र में राख रंग, किनारे भूरे)', 'बाली की गर्दन का सड़ना'],
        prevention: ['Balanced potassium', 'Avoid excess nitrogen'],
        prevention_hi: ['पोटाश की संतुलित मात्रा', 'यूरिया की अधिकता से बचें'],
        image_url: '/assets/demo/leaf_rice.jpg'
      },
      {
        id: 4,
        crop: 'Cotton',
        name: 'Pink Bollworm Damage',
        name_hi: 'गुलाबी सुंडी क्षति',
        pathogen_type: 'Pest',
        scientific_name: 'Pectinophora gossypiella',
        severity_level: 'Moderate',
        symptoms: ['Rosetted unopened flowers', 'Bore holes on green bolls plugged with frass'],
        symptoms_hi: ['गुलाब की तरह बंद फूल', 'डोडियों पर छेद और मल'],
        prevention: ['Install pheromone traps (8/acre)', 'Destroy crop residue'],
        prevention_hi: ['फेरोमोन ट्रैप लगाएं', 'अवशेष नष्ट करें'],
        image_url: '/assets/demo/leaf_cotton.jpg'
      },
      {
        id: 5,
        crop: 'Chilli',
        name: 'Chilli Leaf Curl (Murda Complex)',
        name_hi: 'मिर्च का पर्ण कुंचन रोग (मुरड़ा रोग)',
        pathogen_type: 'Virus / Vector',
        scientific_name: 'Begomovirus',
        severity_level: 'Severe',
        symptoms: ['Upward curling of leaf margins', 'Severe stunting and bushy growth'],
        symptoms_hi: ['पत्तियों का ऊपर मुड़ना', 'पौधे की बढ़वार रुकना'],
        prevention: ['Grow maize barrier rows', 'Yellow sticky traps'],
        prevention_hi: ['मेड़ पर मक्का लगाएं', 'पीले कार्ड लगाएं'],
        image_url: '/assets/demo/leaf_chilli.jpg'
      },
      {
        id: 6,
        crop: 'Wheat',
        name: 'Yellow Rust (Stripe Rust)',
        name_hi: 'गेहूं का पीला रतुआ (स्ट्राइप रस्ट)',
        pathogen_type: 'Fungus',
        scientific_name: 'Puccinia striiformis',
        severity_level: 'Severe',
        symptoms: ['Yellow powder stripes parallel to leaf veins', 'Premature flag leaf drying'],
        symptoms_hi: ['पत्ती की नसों के समानांतर पीली धारियां', 'झंडा पत्ती का सूखना'],
        prevention: ['Sow rust-resistant varieties', 'Timely sowing'],
        prevention_hi: ['रोगरोधी किस्में लगाएं', 'समय पर बुवाई'],
        image_url: '/assets/demo/leaf_wheat.jpg'
      }
    ];
  },

  getDiseaseDetail: async (id: number): Promise<Disease> => {
    try {
      const res = await fetch(`${API_BASE}/diseases/${id}`);
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }

    return {
      id: id,
      crop: 'Tomato',
      name: 'Early Blight',
      name_hi: 'अगेती झुलसा (अर्ली ब्लाइट)',
      pathogen_type: 'Fungus',
      scientific_name: 'Alternaria solani',
      severity_level: 'Moderate',
      symptoms: [
        'Target-board brown circular concentric rings on lower leaves',
        'Yellow halo around diseased spots',
        'Premature defoliation exposing green fruit'
      ],
      symptoms_hi: [
        'निचली पत्तियों पर गोल कत्थई छल्लेदार धब्बे (टारगेट बोर्ड)',
        'धब्बों के चारों ओर पीला घेरा',
        'पत्तियों का समय से पहले सूखकर गिरना'
      ],
      possible_causes: ['Warm humid weather (24-29°C)', 'Overhead sprinkler splash', 'Crowded plant spacing'],
      prevention: ['Plant staking', 'Organic straw mulch', 'Crop rotation with non-solanaceous crops'],
      prevention_hi: ['पौधों को डंडों का सहारा दें', 'पुआल की मल्चिंग करें', 'फसल चक्र अपनाएं'],
      management: ['Spray Mancozeb 75% WP @ 2g/L', 'Apply bio-fungicide Trichoderma harzianum @ 5g/L'],
      management_hi: ['मैंकोजेब 75% WP (2 ग्राम/लीटर) का छिड़काव करें', 'ट्राइकोडर्मा हरजिएनम का जैविक प्रयोग करें'],
      similar_diseases: ['Septoria Leaf Spot', 'Late Blight', 'Bacterial Canker'],
      sources: [
        {
          title: 'ICAR-IIVR Tomato Advisory',
          organization: 'Indian Institute of Vegetable Research',
          url: 'https://iivr.icar.gov.in'
        }
      ],
      image_url: '/assets/demo/leaf_tomato.jpg'
    };
  },

  // Expert Review
  requestExpertReview: async (diagnosisId: number, notes?: string) => {
    try {
      const res = await fetch(`${API_BASE}/expert-review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ diagnosis_id: diagnosisId, expert_notes: notes })
      });
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }
    return { status: 'Case submitted to expert queue', review_id: 101 };
  },

  getExpertCases: async (): Promise<ExpertCase[]> => {
    try {
      const res = await fetch(`${API_BASE}/expert/cases`);
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }

    return [
      {
        diagnosis_id: 3,
        crop: 'Rice',
        ai_prediction: 'Rice Blast',
        ai_confidence: 0.85,
        severity: 'Moderate',
        expert_status: 'pending',
        image_url: '/assets/demo/leaf_rice.jpg',
        submitted_at: '2026-09-21T09:15:00Z'
      },
      {
        diagnosis_id: 1,
        crop: 'Tomato',
        ai_prediction: 'Early Blight',
        ai_confidence: 0.91,
        severity: 'Moderate',
        expert_status: 'reviewed',
        image_url: '/assets/demo/leaf_tomato.jpg',
        submitted_at: '2026-09-23T01:00:00Z'
      }
    ];
  },

  resolveExpertCase: async (diagnosisId: number, status: string, confirmedDisease: string, notes: string, prescription?: string) => {
    try {
      const res = await fetch(`${API_BASE}/expert/cases/${diagnosisId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          confirmed_disease: confirmedDisease,
          expert_notes: notes,
          recommended_prescription: prescription
        })
      });
      if (res.ok) return await res.json();
    } catch {
      // Fallback
    }
    return { status: 'Expert review saved successfully' };
  }
};

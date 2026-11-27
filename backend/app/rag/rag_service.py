import os
import re
from pathlib import Path
from typing import List, Dict, Any, Optional
from app.core.config import settings, BASE_DIR

# Agricultural Hindi to English synonyms for semantic keyword expansion
HINDI_AGRI_SYNONYMS = {
    "मिर्च": ["chilli", "pepper", "leaf curl", "thrips"],
    "कपास": ["cotton", "bollworm", "pest"],
    "धान": ["rice", "paddy", "blast"],
    "चावल": ["rice", "paddy"],
    "आलू": ["potato", "late blight", "blight"],
    "टमाटर": ["tomato", "early blight", "blight"],
    "सोयाबीन": ["soybean", "powdery mildew", "frogeye", "septoria", "target spot"],
    "गेहूं": ["wheat", "yellow rust", "stripe rust", "rust"],
    "मक्का": ["maize", "corn", "fall armyworm", "armyworm", "borer"],
    "पीली": ["yellow", "chlorosis", "nitrogen", "deficiency"],
    "पीला": ["yellow", "chlorosis", "nitrogen", "deficiency"],
    "सफेद": ["white", "powdery mildew", "powder", "whitefly"],
    "काला": ["black", "dark spots", "necrosis", "blight"],
    "भूरा": ["brown", "brown spot", "rust", "necrosis"],
    "बारिश": ["rain", "monsoon", "fungal", "drainage", "waterlogging"],
    "मौसम": ["weather", "humidity", "rain", "temperature"],
    "पानी": ["water", "irrigation", "drainage", "waterlogging"],
    "सुंडी": ["bollworm", "caterpillar", "pest", "armyworm", "borer"],
    "कीट": ["pest", "insect", "thrips", "whitefly", "aphid"],
    "कीड़ा": ["pest", "insect", "worm", "caterpillar"],
    "झुलसा": ["blight", "early blight", "late blight", "fungal"],
    "धब्बा": ["spot", "leaf spot", "lesion", "fungal"],
    "फफूंद": ["fungus", "fungal", "mildew", "blight", "rust"],
    "खाद": ["fertilizer", "npk", "urea", "nitrogen", "potash", "dap"],
    "उर्वरक": ["fertilizer", "nutrient", "soil health", "npk"],
    "छिड़काव": ["spray", "fungicide", "pesticide", "dosage"],
    "दवा": ["medicine", "chemical", "fungicide", "pesticide", "spray"],
    "रोकथाम": ["control", "management", "prevention", "remedy"],
    "इलाज": ["treatment", "remedy", "control", "cure"],
    "जैविक": ["organic", "neem oil", "trichoderma", "biological"],
    "सिंचाई": ["irrigation", "watering", "moisture"],
}

class RAGService:
    """
    Agricultural Retrieval-Augmented Generation (RAG) Service.
    Loads curated knowledge documents from ICAR/KVK/FAO, chunks text,
    indexes content, and retrieves relevant agricultural context for farmer inquiries.
    Integrates Gemini AI generation when online, with an intelligent agronomist engine fallback.
    """

    def __init__(self, documents_dir: Optional[Path] = None):
        self.documents_dir = documents_dir or settings.KNOWLEDGE_DIR
        self.chunks: List[Dict[str, Any]] = []
        self._load_documents()

    def _load_documents(self):
        self.chunks = []
        if not self.documents_dir.exists():
            return

        for filepath in self.documents_dir.glob("*.md"):
            try:
                content = filepath.read_text(encoding="utf-8")
                # Parse frontmatter if present
                meta = {
                    "source_file": filepath.name,
                    "title": filepath.stem.replace("_", " ").title(),
                    "source_org": "ICAR - Indian Council of Agricultural Research",
                    "source_url": "https://icar.org.in"
                }

                if content.startswith("---"):
                    parts = content.split("---", 2)
                    if len(parts) >= 3:
                        frontmatter_raw = parts[1]
                        body = parts[2]
                        for line in frontmatter_raw.strip().split("\n"):
                            if ":" in line:
                                k, v = line.split(":", 1)
                                meta[k.strip()] = v.strip().strip('"').strip("'")
                    else:
                        body = content
                else:
                    body = content

                # Chunk body by headers or paragraphs
                sections = re.split(r'\n(?=##?\s)', body)
                for idx, sec in enumerate(sections):
                    clean_sec = sec.strip()
                    if len(clean_sec) > 40:
                        self.chunks.append({
                            "chunk_id": f"{filepath.stem}_{idx}",
                            "content": clean_sec,
                            "title": meta.get("title", filepath.stem),
                            "crop": meta.get("crop", "General"),
                            "disease": meta.get("disease", "Crop Care"),
                            "source_org": meta.get("source_org", "ICAR / KVK Advisory"),
                            "source_url": meta.get("source_url", "https://icar.org.in"),
                            "published_date": meta.get("published_date", "2024")
                        })
            except Exception as e:
                print(f"Error loading document {filepath}: {e}")

    def search_knowledge(self, query: str, top_k: int = 3) -> List[Dict[str, Any]]:
        """
        Retrieves top matching knowledge chunks using token overlap,
        Hindi-English agricultural synonym expansion, and semantic weights.
        """
        if not self.chunks:
            self._load_documents()

        # Expand query tokens with Hindi agricultural synonyms
        expanded_query = query.lower()
        for hi_word, en_syns in HINDI_AGRI_SYNONYMS.items():
            if hi_word in expanded_query:
                expanded_query += " " + " ".join(en_syns)

        query_tokens = set(re.findall(r'\w+', expanded_query))
        stop_words = {
            "the", "is", "at", "which", "on", "and", "a", "an", "in", "to", "for",
            "of", "my", "what", "should", "i", "do", "why", "are", "how", "can",
            "का", "की", "के", "में", "से", "पर", "है", "हैं", "क्या", "करें", "हो"
        }
        query_tokens = {w for w in query_tokens if w not in stop_words and len(w) > 1}

        scored_chunks = []
        for chunk in self.chunks:
            chunk_text = (
                chunk["title"] + " " + chunk["crop"] + " " +
                chunk["disease"] + " " + chunk["content"]
            ).lower()
            score = 0
            for token in query_tokens:
                if token in chunk_text:
                    score += 2
                    if token in chunk["crop"].lower():
                        score += 8  # Strong bonus for exact crop match
                    if token in chunk["disease"].lower():
                        score += 6  # Strong bonus for exact disease match

            if score > 0:
                scored_chunks.append((score, chunk))

        scored_chunks.sort(key=lambda x: x[0], reverse=True)
        return [c for _, c in scored_chunks[:top_k]]

    def _call_gemini_if_available(
        self,
        query: str,
        language: str = "en",
        context_chunks: Optional[List[Dict[str, Any]]] = None
    ) -> Optional[Dict[str, Any]]:
        """
        Attempts to call the Google Gemini generative model via HTTP if API key is configured and network is open.
        Returns None to fall back to the local grounded agronomist engine.
        """
        api_key = os.getenv("GEMINI_API_KEY")
        if not api_key:
            # Check .env file directly if os.getenv hasn't loaded it
            env_file = BASE_DIR / ".env"
            if env_file.exists():
                try:
                    for line in env_file.read_text(encoding="utf-8").splitlines():
                        if line.startswith("GEMINI_API_KEY="):
                            api_key = line.split("=", 1)[1].strip()
                            break
                except Exception:
                    pass

        if not api_key:
            return None

        try:
            import httpx

            # Build grounded RAG prompt
            context_text = ""
            if context_chunks:
                context_text = "\n\n".join([
                    f"--- Source: {c['title']} ({c['source_org']}) ---\n{c['content']}"
                    for c in context_chunks
                ])

            lang_instruction = (
                "Respond in clear, respectful, natural Hindi (हिन्दी) using common agricultural terminology (e.g. एनपीके, यूरिया, छिड़काव)."
                if language == "hi"
                else "Respond in clear, concise, professional English."
            )

            prompt = (
                f"You are AgriSathi (एग्रीसाथी), an expert AI agronomist and crop doctor affiliated with ICAR and KVK.\n"
                f"{lang_instruction}\n\n"
                f"Farmer Query: \"{query}\"\n\n"
                f"ICAR Knowledge Context:\n{context_text}\n\n"
                f"Instructions:\n"
                f"1. Directly and specifically answer the farmer's question. Do not give a generic greeting.\n"
                f"2. Give precise practical steps: chemical names, exact dosages (g/L or ml/L), and water volumes.\n"
                f"3. Include an organic / cultural management alternative where applicable.\n"
                f"4. Add safety precautions or timing guidance.\n"
                f"5. Keep the tone respectful, clear, and actionable.\n"
            )

            url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={api_key}"
            payload = {
                "contents": [
                    {
                        "parts": [{"text": prompt}]
                    }
                ],
                "generationConfig": {
                    "temperature": 0.3,
                    "maxOutputTokens": 800
                }
            }

            resp = httpx.post(url, json=payload, timeout=6.0)
            if resp.status_code == 200:
                data = resp.json()
                answer = data["candidates"][0]["content"]["parts"][0]["text"].strip()
                if answer and len(answer) > 30:
                    sources = []
                    if context_chunks:
                        for c in context_chunks:
                            sources.append({
                                "title": c["title"],
                                "organization": c["source_org"],
                                "url": c["source_url"]
                            })
                    else:
                        sources.append({
                            "title": "ICAR Farmer Advisory Guidelines",
                            "organization": "Indian Council of Agricultural Research",
                            "url": "https://icar.org.in"
                        })

                    # Generate dynamic follow-up suggestions
                    followups = (
                        ["बचाव के लिए कौन सा जैविक छिड़काव करें?", "दवा का छिड़काव कितने दिनों बाद दोहराएं?", "मौसम का इस पर क्या असर पड़ेगा?"]
                        if language == "hi"
                        else ["What organic alternative can I use?", "When should I repeat the spray?", "How does weather affect this?"]
                    )

                    return {
                        "text": answer,
                        "sources": sources,
                        "suggested_followups": followups
                    }
        except Exception:
            # Fall back to local grounded agronomist engine
            pass

        return None

    def _synthesize_local_response(
        self,
        query: str,
        language: str = "en",
        results: Optional[List[Dict[str, Any]]] = None
    ) -> Dict[str, Any]:
        """
        Local grounded agronomist response engine.
        Answers specifically according to the user's question across all crops,
        diseases, pests, fertilizers, and farming practices without generic repetition.
        """
        q = query.lower()

        # -------------------------------------------------------------
        # 1. TOPIC: CHILLI / MIRCH (Leaf curl, thrips, mites, whitefly)
        # -------------------------------------------------------------
        if any(w in q for w in ["chilli", "chili", "pepper", "mirch", "मिर्च", "मरोड़", "मुड़", "थ्रिप्स", "माइट"]):
            if any(w in q for w in ["curl", "curl", "मरोड़", "मुड़", "सिकुड़", "thrips", "mite", "whitefly"]):
                if language == "hi":
                    answer = (
                        "🌶️ **मिर्च में पत्ती मरोड़ (लीफ कर्ल) एवं कीट प्रबंधन (ICAR-IIHR सलाह):**\n\n"
                        "पत्तियों का मुड़ना मुख्यतः दो कारणों से होता है:\n"
                        "• **पत्तियां ऊपर की ओर मुड़ना (नाव जैसी):** यह **थ्रिप्स कीट** और सफेद मक्खी द्वारा फैलाए जाने वाले **लीफ कर्ल वायरस** का लक्षण है।\n"
                        "• **पत्तियां नीचे की ओर मुड़ना (उल्टी नाव जैसी):** यह सूक्ष्म **माइट्स (मकड़ी)** के प्रकोप के कारण होता है।\n\n"
                        "**तत्काल रासायनिक उपाय:**\n"
                        "1. **थ्रिप्स एवं सफेद मक्खी के लिए:** डायफेंथियूरॉन 50% WP (Diafenthiuron) @ 1.2 ग्राम/लीटर या फिप्रोनिल 5% SC @ 1.5 मिली/लीटर का छिड़काव करें।\n"
                        "2. **माइट्स (मकड़ी) के लिए:** स्पाइरोमेसिफेन 22.9% SC (Spiromesifen) @ 1.0 मिली/लीटर का छिड़काव करें।\n\n"
                        "**जैविक एवं निवारक उपाय:**\n"
                        "• प्रति एकड़ 10-12 पीले और नीले चिपचिपे कार्ड (Sticky Traps) लगाएं।\n"
                        "• नीम का तेल 10,000 ppm @ 2-3 मिली/लीटर पानी में मिलाकर स्प्रे करें।\n"
                        "• अत्यधिक संक्रमित व बौने पौधों को उखाड़कर नष्ट कर दें।"
                    )
                    followups = ["नीम तेल का स्प्रे कैसे करें?", "सफेद मक्खी को कैसे रोकें?", "रासायनिक दवा का दूसरा स्प्रे कब करें?"]
                else:
                    answer = (
                        "🌶️ **Chilli Leaf Curl & Thrips/Mites Management (ICAR-IIHR Advisory):**\n\n"
                        "Leaf curling in chillies occurs from two distinct pest complexes:\n"
                        "• **Upward curling (boat-shaped):** Caused by **Thrips** (*Scirtothrips dorsalis*) and Begomovirus transmitted by Whiteflies.\n"
                        "• **Downward curling (inverted boat):** Caused by Yellow Mites (*Polyphagotarsonemus latus*).\n\n"
                        "**Immediate Chemical Actions:**\n"
                        "1. **For Thrips & Whiteflies:** Foliar spray of Diafenthiuron 50% WP @ 1.2 g/L or Fipronil 5% SC @ 1.5 ml/L.\n"
                        "2. **For Yellow Mites:** Apply Spiromesifen 22.9% SC @ 1.0 ml/L or Propargite 57% EC @ 2.0 ml/L.\n\n"
                        "**Integrated Preventive Measures:**\n"
                        "• Install 10–12 yellow and blue sticky cards per acre to trap vectors.\n"
                        "• Spray Neem oil 10,000 ppm @ 2.5 ml/L during early infestation.\n"
                        "• Rogue out and burn stunted, virus-infected plants immediately."
                    )
                    followups = ["What is the dosage of Neem oil?", "How to distinguish thrips from mites?", "When to repeat the chemical spray?"]
                return self._format_result(answer, results, followups, "Chilli Leaf Curl & Thrips Management", "https://iihr.res.in")

        # -------------------------------------------------------------
        # 2. TOPIC: COTTON / KAPAS (Pink bollworm, whitefly, pests)
        # -------------------------------------------------------------
        if any(w in q for w in ["cotton", "kapas", "कपास", "गुलाबी", "सुंडी", "bollworm", "pink bollworm"]):
            if language == "hi":
                answer = (
                    "🌿 **कपास में गुलाबी सुंडी एवं रस चूसक कीट प्रबंधन (ICAR-CICR सलाह):**\n\n"
                    "गुलाबी सुंडी (Pink Bollworm) फूलों में 'गुलाब जैसी बनावट' (Rosette flowers) बनाती है और डेंडों (Bolls) के अंदर घुसकर बीज और रुई को नष्ट करती है।\n\n"
                    "**तत्काल रासायनिक उपाय:**\n"
                    "1. **शुरुआती से मध्यम प्रकोप:** इमामेक्टिन बेंजोएट 5% SG (Emamectin Benzoate) @ 0.5 ग्राम/लीटर (100 ग्राम/एकड़) का छिड़काव करें।\n"
                    "2. **गंभीर डेंडो संक्रमण:** क्लोरैंट्रानिलिप्रोल 18.5% SC @ 0.3 मिली/लीटर या स्पिनोसैड 45% SC @ 0.35 मिली/लीटर का छिड़काव करें।\n\n"
                    "**एकीकृत कीट प्रबंधन (IPM):**\n"
                    "• खेत में 5-8 फेरोमोन ट्रैप (Pheromone Traps) प्रति एकड़ लगाएं ताकि पतंगों की निगरानी हो सके।\n"
                    "• ट्राइकोग्रामा (Trichogramma bactrae) अंड परजीवी कार्ड @ 60,000 अंडे/एकड़ छोड़ें।\n"
                    "• गिरे हुए संक्रमित फूल और डेंडों को एकत्र कर खेत से बाहर नष्ट करें।"
                )
                followups = ["फेरोमोन ट्रैप कैसे लगाएं?", "कपास में यूरिया की मात्रा कितनी रखें?", "इमामेक्टिन बेंजोएट का दूसरा छिड़काव कब करें?"]
            else:
                answer = (
                    "🌿 **Cotton Pink Bollworm & Sucking Pest Management (ICAR-CICR Advisory):**\n\n"
                    "Pink Bollworm (*Pectinophora gossypiella*) larvae enter squares and young bolls, resulting in 'rosette flowers' and stained, damaged lint.\n\n"
                    "**Immediate Actions:**\n"
                    "1. **Initial Infestation:** Spray Emamectin Benzoate 5% SG @ 0.5 g/L (100 g/acre) in 200 L water.\n"
                    "2. **Severe Boll Attack:** Apply Chlorantraniliprole 18.5% SC @ 0.3 ml/L or Spinosad 45% SC @ 0.35 ml/L with uniform canopy coverage.\n\n"
                    "**IPM Measures:**\n"
                    "• Install 5–8 Pheromone traps per acre with Gossyplure septa for monitoring.\n"
                    "• Release egg parasitoid *Trichogramma bactrae* @ 60,000/acre at weekly intervals.\n"
                    "• Avoid excessive nitrogenous fertilizers which promote heavy, succulent foliage."
                )
                followups = ["How many pheromone traps per acre?", "When to spray Emamectin Benzoate?", "How to manage whiteflies in cotton?"]
            return self._format_result(answer, results, followups, "Cotton Bollworm IPM Strategy", "https://cicr.icar.gov.in")

        # -------------------------------------------------------------
        # 3. TOPIC: RICE / PADDY / DHAN (Blast, sheath blight, water)
        # -------------------------------------------------------------
        if any(w in q for w in ["rice", "paddy", "dhan", "धान", "चावल", "blast", "ब्लास्ट", "झोंका"]):
            if language == "hi":
                answer = (
                    "🌾 **धान में झोंका (Blast) एवं शीथ ब्लाइट प्रबंधन (ICAR-NRRI सलाह):**\n\n"
                    "धान का झोंका रोग (*Magnaporthe oryzae*) पत्तियों पर आंख या तकली के आकार के (नाव जैसे) भूरे धब्बे बनाता है, जिनके किनारे कत्थई और केंद्र राख जैसे होते हैं।\n\n"
                    "**तत्काल रासायनिक उपाय:**\n"
                    "1. **पत्ती झोंका (Leaf Blast):** ट्राइसाइक्लाजोल 75% WP (Tricyclazole) @ 0.6 ग्राम/लीटर (120 ग्राम/एकड़) का छिड़काव करें। यह फफूंदनाशी 21 दिनों तक सुरक्षा देता है।\n"
                    "2. **गर्दन झोंका (Neck Blast) से बचाव:** बालियां निकलते समय (Booting / Panicle emergence stage) एज़ोक्सीस्ट्रोबिन + डाइफेनोकोनाजोल @ 1 मिली/लीटर का सुरक्षात्मक स्प्रे करें।\n\n"
                    "**महत्वपूर्ण सावधानियां:**\n"
                    "• रोग दिखाई देने पर तुरंत यूरिया (नाइट्रोजन) का छिड़काव रोक दें।\n"
                    "• खेत में 2-3 इंच का पानी बनाए रखें, खेत को सूखने न दें।"
                )
                followups = ["ट्राइसाइक्लाजोल का छिड़काव कब दोहराएं?", "शीथ ब्लाइट के क्या लक्षण हैं?", "धान में पोटाश की क्या भूमिका है?"]
            else:
                answer = (
                    "🌾 **Rice Blast Disease Management Guide (ICAR-NRRI Advisory):**\n\n"
                    "Rice Blast (*Magnaporthe oryzae*) manifests as spindle-shaped (diamond/eye-like) lesions with gray-ash centers and reddish-brown margins on leaf blades.\n\n"
                    "**Immediate Actions:**\n"
                    "1. **Leaf Blast Phase:** Spray Tricyclazole 75% WP @ 0.6 g/L (120 g/acre) in 200 L water immediately at lesion onset.\n"
                    "2. **Neck Blast Prevention:** Apply Azoxystrobin 18.2% + Difenoconazole 11.4% SC @ 1.0 ml/L at late tillering and early panicle emergence.\n\n"
                    "**Critical Field Rules:**\n"
                    "• Immediately halt top-dressing of urea as high nitrogen drastically accelerates spore penetration.\n"
                    "• Maintain 3–5 cm water depth continuously; avoid drought stress."
                )
                followups = ["Can I spray urea during blast infection?", "How to prevent neck blast?", "What is the water level required?"]
            return self._format_result(answer, results, followups, "Rice Blast Diagnosis and Control", "https://icar-nrri.in")

        # -------------------------------------------------------------
        # 4. TOPIC: SOYBEAN (Powdery mildew, frogeye, target spot, septoria)
        # -------------------------------------------------------------
        if any(w in q for w in ["soybean", "सोयाबीन", "mildew", "frogeye", "septoria", "target spot"]):
            if any(w in q for w in ["mildew", "सफेद", "पाउडर", "white"]):
                if language == "hi":
                    answer = (
                        "🌱 **सोयाबीन में चूर्णिल आसिता (पाउडरी मिल्ड्यू) नियंत्रण (ICAR-IISR सलाह):**\n\n"
                        "पत्तियों की ऊपरी सतह और नसों पर सफेद-धूसर रंग का टेलकम पाउडर जैसा फफूंद जाल जम जाता है, जिससे पत्तियां पीली पड़कर सूखने लगती हैं।\n\n"
                        "**तत्काल रासायनिक उपाय:**\n"
                        "1. घुलनशील गंधक (Wettable Sulphur 80% WP) @ 3.0 ग्राम/लीटर (1.25 किग्रा/हेक्टेयर) पानी में मिलाकर छिड़कें।\n"
                        "2. अधिक संक्रमण की स्थिति में हेक्साकोनाजोल 5% EC @ 1.0 मिली/लीटर या टेबुकोनाजोल 25.9% EC @ 1.0 मिली/लीटर का छिड़काव करें।\n\n"
                        "**सावधानी:** दोपहर की तेज धूप (>35°C) में सल्फर का छिड़काव न करें ताकि पत्तियों पर जलन न हो।"
                    )
                    followups = ["सल्फर का दूसरा स्प्रे कितने दिन बाद करें?", "क्या सोयाबीन में कीटनाशक के साथ मिला सकते हैं?"]
                else:
                    answer = (
                        "🌱 **Soybean Powdery Mildew Management (ICAR-IISR Advisory):**\n\n"
                        "Characterized by white, talcum-like powdery fungal patches on upper leaf surfaces and foliage chlorosis caused by *Erysiphe diffusa*.\n\n"
                        "**Immediate Actions:**\n"
                        "1. Spray Wettable Sulphur 80% WP @ 3.0 g/L (1.25 kg/ha) in 500 L water.\n"
                        "2. In severe infection, apply systemic Hexaconazole 5% EC @ 1.0 ml/L or Tebuconazole 25.9% EC @ 1.0 ml/L.\n\n"
                        "**Precaution:** Avoid sulfur spraying during peak afternoon heat (>35°C) to prevent foliar scorching."
                    )
                    followups = ["When should I repeat the sulfur spray?", "Can I mix sulfur with insecticides?"]
                return self._format_result(answer, results, followups, "Soybean Powdery Mildew Protocol", "https://iisrindore.icar.gov.in")
            else:
                if language == "hi":
                    answer = (
                        "🌱 **सोयाबीन पत्ती धब्बा रोग (फ्रॉगआई, सेप्टोरिया, टारगेट स्पॉट) प्रबंधन:**\n\n"
                        "• **फ्रॉगआई लीफ स्पॉट:** पत्तियों पर गोल धब्बे जिनके केंद्र राख जैसे और किनारे गहरे लाल-बैंगनी होते हैं।\n"
                        "• **सेप्टोरिया भूरा धब्बा:** निचली पत्तियों पर छोटे कोणीय गहरे भूरे धब्बे और चारों ओर पीलापन।\n\n"
                        "**उपचार:**\n"
                        "• पाइराक्लोस्ट्रोबिन 20% WG (Headline) @ 1.0 ग्राम/लीटर या टेबुकोनाजोल + ट्राइफ्लॉक्सीस्ट्रोबिन @ 0.7 ग्राम/लीटर का छिड़काव करें।\n"
                        "• खेत में जलजमाव न होने दें और पौधों के बीच हवा का संचार बनाए रखें।"
                    )
                    followups = ["सोयाबीन में फलियां भरते समय कौन सा स्प्रे करें?", "पीला मोज़ेक वायरस की क्या पहचान है?"]
                else:
                    answer = (
                        "🌱 **Soybean Foliar Fungal Spot Management (ICAR-IISR Advisory):**\n\n"
                        "Common foliar diseases include Frogeye Leaf Spot (*Cercospora sojina*) and Septoria Brown Spot.\n\n"
                        "**Treatment:**\n"
                        "• Apply Pyraclostrobin 20% WG @ 1.0 g/L or Tebuconazole + Trifloxystrobin 75% WG @ 0.7 g/L at R1-R3 reproductive stages.\n"
                        "• Maintain recommended row spacing (45 cm) for proper canopy ventilation."
                    )
                    followups = ["What spray is recommended at pod filling?", "How to detect yellow mosaic virus?"]
                return self._format_result(answer, results, followups, "Soybean Disease Management Protocol", "https://iisrindore.icar.gov.in")

        # -------------------------------------------------------------
        # 5. TOPIC: WHEAT / GEHUN (Yellow rust, fertilizer, irrigation)
        # -------------------------------------------------------------
        if any(w in q for w in ["wheat", "gehun", "गेहूं", "rust", "रतुआ", "पीला रतुआ", "stripe rust"]):
            if language == "hi":
                answer = (
                    "🌾 **गेहूं में पीला रतुआ (Yellow Rust) एवं फसल सुरक्षा (ICAR-IIWBR सलाह):**\n\n"
                    "पीला रतुआ (*Puccinia striiformis*) पत्तियों की नसों के समानांतर चमकीली पीली धारियों या फफोले के रूप में दिखाई देता है। छूने पर अंगुलियों पर हल्दी जैसा पीला पाउडर लग जाता है।\n\n"
                    "**तत्काल रासायनिक उपाय:**\n"
                    "1. लक्षण दिखते ही प्रोपिकोनाजोल 25% EC (Tilt) @ 1.0 मिली/लीटर (200 मिली/एकड़) या टेबुकोनाजोल 25.9% EC @ 1.0 मिली/लीटर का 200 लीटर पानी में घोल बनाकर छिड़कें।\n"
                    "2. यदि बादल छाए रहें और सुबह कोहरा बना रहे, तो 15 दिन बाद दूसरा छिड़काव करें।\n\n"
                    "**सावधानी:** तेज हवा के समय स्प्रे न करें और पत्तियों के दोनों तरफ अच्छी तरह दवा पहुंचाएं।"
                )
                followups = ["गेहूं में पहली सिंचाई कब करनी चाहिए?", "कनकी (गुल्ली डंडा) खरपतवार का नियंत्रण कैसे करें?"]
            else:
                answer = (
                    "🌾 **Wheat Stripe Rust (Yellow Rust) Management (ICAR-IIWBR Advisory):**\n\n"
                    "Stripe rust (*Puccinia striiformis*) appears as parallel stripes of bright yellow powdery pustules along leaf veins, rubbing off easily on fingers.\n\n"
                    "**Immediate Actions:**\n"
                    "1. Spray Propiconazole 25% EC @ 1.0 ml/L (200 ml/acre) in 200 L water at the very first sign of yellow pustules.\n"
                    "2. If foggy, cool weather persists, repeat spray after 15 days.\n\n"
                    "**Prevention:** Sow resistant varieties like DBW 187, DBW 222, or HD 3086; avoid delayed sowing past November."
                )
                followups = ["When is the first critical irrigation for wheat?", "How to manage Phalaris minor weed?"]
            return self._format_result(answer, results, followups, "Wheat Stripe Rust Management", "https://iiwbr.icar.gov.in")

        # -------------------------------------------------------------
        # 6. TOPIC: MAIZE / MAKKA (Fall armyworm, stem borer)
        # -------------------------------------------------------------
        if any(w in q for w in ["maize", "corn", "makka", "मक्का", "armyworm", "fall armyworm", "फॉल आर्मीवर्म"]):
            if language == "hi":
                answer = (
                    "🌽 **मक्का में फॉल आर्मीवर्म (FAW) नियंत्रण (ICAR-IIMR सलाह):**\n\n"
                    "फॉल आर्मीवर्म सुंडी मक्का के केंद्रीय पोंगे (Whorl) में घुसकर पत्तियों को खाती है और लकड़ी के बुरादे जैसा मल छोड़ती है।\n\n"
                    "**तत्काल उपाय:**\n"
                    "1. **शुरुआती अवस्था में:** सूखी बारीक रेत और चूने को (9:1 अनुपात) मिलाकर पौधों के पोंगे में डालें।\n"
                    "2. **मध्यम से गंभीर प्रकोप:** क्लोरैंट्रानिलिप्रोल 18.5% SC (Coragen) @ 0.4 मिली/लीटर या इमामेक्टिन बेंजोएट 5% SG @ 0.4 ग्राम/लीटर का नोजल पोंगे के अंदर रखकर सीधा छिड़काव करें।\n"
                    "3. **फेरोमोन ट्रैप:** 5 ट्रैप प्रति एकड़ लगाकर वयस्क पतंगों की निगरानी करें।"
                )
                followups = ["पोंगे में बालू और चूना कैसे डालें?", "मक्का में खरपतवार नियंत्रण कैसे करें?"]
            else:
                answer = (
                    "🌽 **Maize Fall Armyworm (*Spodoptera frugiperda*) Management (ICAR-IIMR Advisory):**\n\n"
                    "FAW larvae feed deep inside the central whorl, creating ragged shot-holes and dense sawdust-like fecal frass.\n\n"
                    "**Immediate Actions:**\n"
                    "1. **Cultural Whorl Application:** Drop dry fine sand mixed with slaked lime (9:1 ratio) directly into whorls.\n"
                    "2. **Targeted Chemical Spray:** Apply Chlorantraniliprole 18.5% SC @ 0.4 ml/L or Emamectin Benzoate 5% SG @ 0.4 g/L pointing the nozzle directly into the central whorl.\n"
                    "3. Install 5 FAW pheromone traps per acre for pest scouting."
                )
                followups = ["How to apply sand and lime into whorls?", "What is the fertilizer schedule for maize?"]
            return self._format_result(answer, results, followups, "Fall Armyworm IPM in Maize", "https://iimr.icar.gov.in")

        # -------------------------------------------------------------
        # 7. TOPIC: TOMATO / POTATO (Early blight, late blight)
        # -------------------------------------------------------------
        if any(w in q for w in ["tomato", "tamatar", "टमाटर"]):
            if language == "hi":
                answer = (
                    "🍅 **टमाटर में अगेती झुलसा (Early Blight) एवं पत्ती मरोड़ रोग (ICAR-IIVR सलाह):**\n\n"
                    "• **अगेती झुलसा (Alternaria solani):** निचली पत्तियों पर गोल, कत्थई छल्लेदार (Target-board) धब्बे बनते हैं जिनके चारों ओर पीला घेरा होता है।\n"
                    "  **उपाय:** मैंकोजेब 75% WP @ 2.5 ग्राम/लीटर या कॉपर ऑक्सीक्लोराइड 50% WP @ 2.5 ग्राम/लीटर का छिड़काव करें। गंभीर दशा में एज़ोक्सीस्ट्रोबिन 23% SC @ 1 मिली/लीटर स्प्रे करें।\n\n"
                    "• **पत्ती मरोड़ (Leaf Curl Virus):** पत्तियां ऊपर मुड़कर सिकुड़ जाती हैं (सफेद मक्खी द्वारा फैलता है)।\n"
                    "  **उपाय:** पीले चिपचिपे कार्ड लगाएं और नीम तेल 10,000 ppm @ 3 मिली/लीटर का छिड़काव करें।"
                )
                followups = ["टमाटर में फल छेदक सुंडी का इलाज?", "मैंकोजेब का दूसरा स्प्रे कब करें?"]
            else:
                answer = (
                    "🍅 **Tomato Early Blight & Leaf Curl Management (ICAR-IIVR Advisory):**\n\n"
                    "• **Early Blight (*Alternaria solani*):** Characterized by concentric circular 'target-board' brown rings surrounded by chlorotic yellow halos on lower foliage.\n"
                    "  **Treatment:** Spray Mancozeb 75% WP @ 2.5 g/L or Copper Oxychloride @ 2.5 g/L. For advanced infection, apply Azoxystrobin 23% SC @ 1.0 ml/L.\n\n"
                    "• **Leaf Curl Virus:** Foliage curls upward into a crinkled cup shape due to whitefly vectors.\n"
                    "  **Treatment:** Install yellow sticky traps and spray Neem oil @ 3 ml/L."
                )
                followups = ["How to manage tomato fruit borer?", "When to apply the second fungicide spray?"]
            return self._format_result(answer, results, followups, "Management of Early Blight in Tomato", "https://iivr.icar.gov.in")

        if any(w in q for w in ["potato", "aaloo", "aalu", "आलू"]):
            if language == "hi":
                answer = (
                    "🥔 **आलू में पछेती झुलसा (Late Blight) प्रबंधन (ICAR-CPRI सलाह):**\n\n"
                    "पछेती झुलसा (*Phytophthora infestans*) कोहरे और उच्च आर्द्रता (>85%) में तेजी से फैलता है। पत्तियों के किनारों पर पानी से भीगे काले-भूरे धब्बे और पत्ती की निचली सतह पर सफेद रुई जैसी फफूंद दिखाई देती है।\n\n"
                    "**उपचार:**\n"
                    "1. **सुरक्षात्मक उपाय:** साइमोक्सानिल 8% + मैंकोजेब 64% WP (Curzate) @ 3.0 ग्राम/लीटर का तुरंत छिड़काव करें।\n"
                    "2. **गंभीर प्रकोप:** मेटालेक्सिल 8% + मैंकोजेब 64% WP (Ridomil Gold) @ 2.5 ग्राम/लीटर पानी में मिलाकर स्प्रे करें।\n"
                    "• खेत में पानी का जमाव न होने दें और मेड़ों पर मिट्टी चढ़ाकर रखें।"
                )
                followups = ["रिडोमिल गोल्ड का छिड़काव कब दोहराएं?", "आलू की खुदाई से पहले क्या सावधानी बरतें?"]
            else:
                answer = (
                    "🥔 **Potato Late Blight Management (ICAR-CPRI Advisory):**\n\n"
                    "Late Blight (*Phytophthora infestans*) spreads rapidly in morning fog and high relative humidity (>85%), causing water-soaked purplish-black lesions with white downy growth underneath.\n\n"
                    "**Immediate Actions:**\n"
                    "1. Spray Cymoxanil 8% + Mancozeb 64% WP @ 3.0 g/L with thorough canopy coverage.\n"
                    "2. In severe outbreaks, apply Metalaxyl-M 4% + Mancozeb 64% WP @ 2.5 g/L.\n"
                    "• Ensure proper drainage and well-formed soil ridges over tuber beds."
                )
                followups = ["When should Ridomil Gold be repeated?", "How to protect potato tubers before harvest?"]
            return self._format_result(answer, results, followups, "Potato Late Blight Protocol", "https://cpri.icar.gov.in")

        # -------------------------------------------------------------
        # 8. TOPIC: YELLOWING / CHLOROSIS (Nutrients, Waterlogging)
        # -------------------------------------------------------------
        if any(w in q for w in ["yellow", "chlorosis", "पीली", "पीला", "पीले", "रंग उड़"]):
            if language == "hi":
                answer = (
                    "🍃 **पत्तियों का पीला पड़ना (क्लोरोसिस) — कारण एवं समाधान (ICAR सलाह):**\n\n"
                    "पत्तियों के पीले पड़ने के मुख्य कारण और उनकी पहचान:\n"
                    "1. **नाइट्रोजन की कमी:** पुरानी और निचली पत्तियां पहले पीली पड़ती हैं और पौधे की बढ़वार रुक जाती है।\n"
                    "   • **समाधान:** 19:19:19 (एनपीके) घुलनशील खाद @ 5 ग्राम/लीटर का पर्णीय छिड़काव करें।\n"
                    "2. **अत्यधिक नमी / जलभराव:** मिट्टी में हवा की कमी से जड़ें काम करना बंद कर देती हैं, जिससे पत्तियां पीली पड़कर लटक जाती हैं।\n"
                    "   • **समाधान:** तुरंत खेत से अतिरिक्त पानी बाहर निकालें।\n"
                    "3. **जिंक या आयरन की कमी:** नई ऊपरी पत्तियां नसों के बीच से पीली पड़ती हैं जबकि नसें हरी रहती हैं।\n"
                    "   • **समाधान:** जिंक सल्फेट 21% @ 5 ग्राम/लीटर + 2.5 ग्राम बुझा चूना मिलाकर स्प्रे करें।"
                )
                followups = ["एनपीके 19:19:19 का स्प्रे कैसे करें?", "जिंक की कमी की क्या पहचान है?", "खेत में जल निकासी कैसे करें?"]
            else:
                answer = (
                    "🍃 **Foliage Chlorosis (Yellowing Leaves) Diagnosis & Remedy (ICAR Guidelines):**\n\n"
                    "Yellowing foliage originates from three primary conditions:\n"
                    "1. **Nitrogen (N) Deficiency:** Older basal leaves turn pale yellow first, with overall stunted crop vigor.\n"
                    "   • **Action:** Foliar application of water-soluble NPK 19:19:19 @ 5.0 g/L (1 kg/acre in 200 L water).\n"
                    "2. **Waterlogging / Poor Drainage:** Root hypoxia prevents nutrient transport, causing limp yellow foliage.\n"
                    "   • **Action:** Unblock perimeter drainage channels immediately.\n"
                    "3. **Micronutrient Deficiency (Zinc / Iron):** Interveinal yellowing on young leaves while veins remain green.\n"
                    "   • **Action:** Foliar spray of Chelated Zinc (Zn-EDTA 12%) @ 1.0 g/L."
                )
                followups = ["How to apply NPK 19:19:19?", "How to identify zinc deficiency?", "How to clear field waterlogging?"]
            return self._format_result(answer, results, followups, "Nutrient Deficiency Management", "https://iari.res.in")

        # -------------------------------------------------------------
        # 9. TOPIC: RAIN / WEATHER / MONSOON / WATERLOGGING
        # -------------------------------------------------------------
        if any(w in q for w in ["rain", "monsoon", "weather", "barish", "बारिश", "मौसम", "बाढ़", "जलभराव"]):
            if language == "hi":
                answer = (
                    "🌧️ **भारी बारिश एवं उच्च आर्द्रता के बाद फसल सुरक्षा (ICAR मौसम सलाह):**\n\n"
                    "बारिश के बाद उच्च नमी (>80%) और गर्म तापमान फफूंदजनित रोगों (झुलसा, सड़न, ब्लाइट) को तेजी से फैलाते हैं।\n\n"
                    "**प्राथमिक कदम:**\n"
                    "1. **जल निकासी:** सबसे पहले मेड़ों की नालियां खोलकर खेत से रुका हुआ पानी तुरंत निकालें।\n"
                    "2. **सुरक्षात्मक फफूंदनाशी छिड़काव:** बारिश रुकने और पत्तियां सूखने पर कॉपर ऑक्सीक्लोराइड 50% WP @ 2.5 ग्राम/लीटर या मैंकोजेब 75% WP @ 2.0 ग्राम/लीटर का सुरक्षात्मक स्प्रे करें।\n"
                    "3. **यूरिया का प्रयोग रोकें:** जब तक खेत से अतिरिक्त नमी न निकल जाए और मिट्टी हवा न ले ले, यूरिया न डालें।"
                )
                followups = ["बारिश के बाद कौन सा फफूंदनाशी सबसे सुरक्षित है?", "जलजमाव से जड़ सड़न से कैसे बचाएं?"]
            else:
                answer = (
                    "🌧️ **Post-Rainfield Fungal Risk Management (ICAR Agromet Advisory):**\n\n"
                    "Extended rainfall combined with high humidity (>80%) drastically multiplies foliar pathogen proliferation.\n\n"
                    "**Immediate Field Protocol:**\n"
                    "1. **Surface Drainage:** Immediately breach low-point furrows to drain standing surface water.\n"
                    "2. **Protective Prophylactic Spray:** As soon as foliage dries, apply Copper Oxychloride 50% WP @ 2.5 g/L or Mancozeb 75% WP @ 2.0 g/L.\n"
                    "3. **Withhold Top-dressing Nitrogen:** Delay urea application until the root zone aerates to prevent succulent tissue vulnerability."
                )
                followups = ["Which contact fungicide is safest after rain?", "How to prevent root rot in waterlogged soil?"]
            return self._format_result(answer, results, followups, "Weather Context Disease Risk Management", "https://icar.org.in")

        # -------------------------------------------------------------
        # 10. TOPIC: FERTILIZERS / NPK / UREA / NUTRITION / SOIL
        # -------------------------------------------------------------
        if any(w in q for w in ["fertilizer", "khad", "urea", "dap", "npk", "खाद", "उर्वरक", "यूरिया", "पोटाश", "पोषक"]):
            if language == "hi":
                answer = (
                    "🧪 **संतुलित पोषक तत्व एवं खाद प्रबंधन (ICAR-IARI सलाह):**\n\n"
                    "फसलों में संतुलित पोषण (NPK 4:2:1 अनुपात) सर्वोत्तम पैदावार सुनिश्चित करता है:\n"
                    "• **बुवाई के समय (बेसल डोज):** संपूर्ण डीएपी (DAP), पोटाश (MOP) एवं एक-तिहाई यूरिया खेत की अंतिम जुताई या बुवाई के समय कतारों में डालें।\n"
                    "• **यूरिया का विभाजन (Split Application):** शेष यूरिया को दो बार में दें—पहला कल्ले फूटते/शाखाएं बनते समय और दूसरा फूल आने से ठीक पहले।\n"
                    "• **पर्णीय स्प्रे (Foliar Booster):** वानस्पतिक बढ़वार के दौरान 19:19:19 घुलनशील खाद @ 5 ग्राम/लीटर का स्प्रे करें ताकि पौधों को तुरंत ऊर्जा मिले।\n"
                    "• **सूक्ष्म पोषक तत्व:** यदि मिट्टी में जिंक की कमी है, तो जिंक सल्फेट 21% @ 20-25 किग्रा/हेक्टेयर बुवाई के समय डालें।"
                )
                followups = ["डीएपी और यूरिया का सही अनुपात क्या है?", "एनपीके 19:19:19 का स्प्रे कब करना चाहिए?", "जैविक खाद कैसे बनाएं?"]
            else:
                answer = (
                    "🧪 **Balanced Crop Nutrition & Fertilizer Protocol (ICAR-IARI Advisory):**\n\n"
                    "Optimal yields require balanced fertilization based on soil testing:\n"
                    "• **Basal Stage (At Sowing):** Apply 100% of Phosphorus (DAP/SSP), 100% of Potassium (MOP), and 1/3rd of Nitrogen placed 5 cm below the seed line.\n"
                    "• **Split Nitrogen Application:** Top-dress the remaining 2/3rd urea in two equal splits—at active tillering/branching and just prior to flowering.\n"
                    "• **Quick Foliar Spray:** Apply water-soluble NPK 19:19:19 @ 5.0 g/L (1 kg/acre in 200 L water) during mid-vegetative growth.\n"
                    "• **Zinc Supplementation:** Apply Zinc Sulphate 21% @ 25 kg/ha in soil during final land preparation."
                )
                followups = ["What is the correct ratio of DAP to urea?", "When is NPK 19:19:19 foliar spray best applied?", "How to apply micronutrients?"]
            return self._format_result(answer, results, followups, "Integrated Crop Nutrition Guidelines", "https://iari.res.in")

        # -------------------------------------------------------------
        # 11. TOPIC: PESTS / INSECTS / CHEMICAL DOSAGE
        # -------------------------------------------------------------
        if any(w in q for w in ["pest", "insect", "keeda", "keet", "कीट", "कीड़ा", "सुंडी", "दवा", "छिड़काव"]):
            if language == "hi":
                answer = (
                    "🐛 **एकीकृत कीट नियंत्रण एवं सुरक्षित छिड़काव (ICAR-NCIPM सलाह):**\n\n"
                    "कीटों की पहचान के अनुसार सही दवा और खुराक का चुनाव करें:\n"
                    "1. **रस चूसक कीट (माहू/एफिड, थ्रिप्स, सफेद मक्खी):**\n"
                    "   • इमिडाक्लोप्रिड 17.8% SL @ 0.5 मिली/लीटर या थायोमेथोक्सम 25% WG @ 0.5 ग्राम/लीटर का छिड़काव करें।\n"
                    "2. **पत्ती खाने वाली सुंडी व छेदक कीट:**\n"
                    "   • इमामेक्टिन बेंजोएट 5% SG @ 0.5 ग्राम/लीटर या क्लोरैंट्रानिलिप्रोल 18.5% SC @ 0.3 मिली/लीटर का छिड़काव करें।\n"
                    "3. **जैविक विकल्प:** नीम का तेल 10,000 ppm @ 3 मिली/लीटर पानी में मिलाकर स्प्रे करें।"
                )
                followups = ["कीटनाशक दवा छिड़कते समय क्या सावधानियां रखें?", "नीम तेल किस-किस कीड़े पर असर करता है?"]
            else:
                answer = (
                    "🐛 **Integrated Pest Management & Spray Guide (ICAR-NCIPM Advisory):**\n\n"
                    "Select targeted treatments based on pest category:\n"
                    "1. **Sucking Pests (Aphids, Thrips, Whiteflies):**\n"
                    "   • Apply Imidacloprid 17.8% SL @ 0.5 ml/L or Thiamethoxam 25% WG @ 0.5 g/L.\n"
                    "2. **Chewing Caterpillars & Borers:**\n"
                    "   • Apply Emamectin Benzoate 5% SG @ 0.5 g/L or Chlorantraniliprole 18.5% SC @ 0.3 ml/L.\n"
                    "3. **Biological Repellent:** Spray Neem oil 10,000 ppm @ 3 ml/L for early nymphs and egg suppression."
                )
                followups = ["What safety precautions are required while spraying?", "Which pests does Neem oil control?"]
            return self._format_result(answer, results, followups, "Integrated Pest Management Guidelines", "https://ncipm.icar.gov.in")

        # -------------------------------------------------------------
        # 12. TOPIC: ORGANIC FARMING / BIOLOGICAL CONTROL
        # -------------------------------------------------------------
        if any(w in q for w in ["organic", "jaivik", "जैविक", "neem", "trichoderma", "नीम"]):
            if language == "hi":
                answer = (
                    "🌿 **जैविक फसल सुरक्षा एवं रोग नियंत्रण (ICAR जैविक कृषि सलाह):**\n\n"
                    "रासायनिक दवाओं के बिना टिकाऊ कीट व रोग प्रबंधन के मुख्य उपाय:\n"
                    "• **नीम का तेल (Neem Oil):** 10,000 ppm @ 3 मिली/लीटर + 1 मिली तरल साबुन मिलाकर स्प्रे करें। यह रस चूसक कीटों और अंडों को नष्ट करता है।\n"
                    "• **ट्राइकोडर्मा विरिडी (Trichoderma viride):** जड़ सड़न व उकठा रोग से बचाव के लिए 5-10 ग्राम प्रति किग्रा बीज उपचारित करें, या 2 किग्रा ट्राइकोडर्मा को 100 किग्रा गोबर की खाद में मिलाकर खेत में डालें।\n"
                    "• **ब्यूवेरिया बासियाना (Beauveria bassiana):** 5 ग्राम/लीटर का स्प्रे सुंडी और भृंग कीटों के जैविक नियंत्रण के लिए अत्यंत प्रभावी है।"
                )
                followups = ["ट्राइकोडर्मा से बीज उपचार कैसे करें?", "जीवामृत बनाने की विधि क्या है?"]
            else:
                answer = (
                    "🌿 **Organic Crop Protection & Bio-Control (ICAR Organic Protocol):**\n\n"
                    "Sustainable, chemical-free methods for managing common crop conditions:\n"
                    "• **Neem Oil 10,000 ppm:** Foliar spray @ 3 ml/L mixed with mild surfactant. Repels whiteflies, aphids, and disrupts larval molting.\n"
                    "• **Trichoderma viride:** Apply @ 5–10 g/kg seed treatment or 2.5 kg enriched in 100 kg compost/acre against soil-borne root rot and wilt.\n"
                    "• **Beauveria bassiana:** Spray @ 5 g/L against caterpillars, beetles, and leaf-feeding larvae."
                )
                followups = ["How to prepare seed treatment with Trichoderma?", "How to make Jeevamrut for soil health?"]
            return self._format_result(answer, results, followups, "Organic Pest and Disease Management", "https://icar.org.in")

        # -------------------------------------------------------------
        # 13. TOPIC: GREETING / CAPABILITIES / GENERAL HELP
        # -------------------------------------------------------------
        if any(w in q for w in ["hi", "hello", "hey", "namaste", "नमस्ते", "कौन हो", "मदद", "help", "who are you"]):
            if language == "hi":
                answer = (
                    "🙏 **नमस्ते! मैं आपका एग्रीसाथी (AgriSathi) कृषि सलाहकार हूँ।**\n\n"
                    "मैं भारतीय कृषि अनुसंधान परिषद (ICAR) और कृषि विज्ञान केंद्रों (KVK) के प्रमाणित ज्ञान से लैस हूँ। मैं आपकी इन कार्यों में सहायता कर सकता हूँ:\n\n"
                    "1. **फसल रोग निदान:** प्रभावित पत्ती की तस्वीर अपलोड करें या लक्षणों का वर्णन करें।\n"
                    "2. **कीट एवं फफूंद नियंत्रण:** सही दवा, सटीक खुराक (मिली या ग्राम प्रति लीटर) और छिड़काव का समय।\n"
                    "3. **उर्वरक एवं पोषण गणना:** यूरिया, डीएपी, पोटाश एवं एनपीके का सही अनुपात।\n"
                    "4. **मौसम एवं मंडी भाव:** बारिश का असर, फफूंद चेतावनी और नजदीकी मंडियों के ताजा दाम।\n\n"
                    "👉 **शुरू करने के लिए बताएं:** आपकी फसल कौन सी है और पत्तियों या तने पर क्या समस्या दिख रही है?"
                )
                followups = ["मिर्च में पत्ती मरोड़ का इलाज", "कपास में गुलाबी सुंडी का नियंत्रण", "धान में झोंका रोग का छिड़काव"]
            else:
                answer = (
                    "🙏 **Hello! I am your AgriSathi (एग्रीसाथी) AI Agronomist Companion.**\n\n"
                    "Powered by verified ICAR and KVK agricultural research guidelines, I can assist you with:\n\n"
                    "1. **Crop Disease Diagnosis:** Upload a photo of an affected leaf or describe visual symptoms.\n"
                    "2. **Pest & Fungicide Guidance:** Exact chemical and organic dosages (g/L or ml/L) and spray schedules.\n"
                    "3. **Fertilizer & Soil Nutrition:** Optimal NPK ratios, urea top-dressing stages, and micronutrient application.\n"
                    "4. **Agromet & Market Advisories:** High-humidity fungal risk warnings and local APMC Mandi rates.\n\n"
                    "👉 **To get started:** Tell me which crop you are cultivating and what symptoms you have noticed."
                )
                followups = ["Chilli leaf curl treatment", "Cotton pink bollworm control", "Rice blast disease spray"]
            return self._format_result(answer, results, followups, "AgriSathi Farmer Companion Guide", "https://icar.org.in")

        # -------------------------------------------------------------
        # 14. DEFAULT: EXTRACT FROM TOP RETRIEVED KNOWLEDGE CHUNK
        # -------------------------------------------------------------
        if results and len(results) > 0:
            top = results[0]
            if language == "hi":
                answer = (
                    f"🌾 **{top['crop']} — {top['disease']} (ICAR वैज्ञानिक परामर्श):**\n\n"
                    f"आपके प्रश्न के आधार पर **{top['title']}** से संबंधित महत्वपूर्ण दिशा-निर्देश:\n\n"
                    f"{top['content'][:500]}...\n\n"
                    f"**सुझाव:** सटीक खुराक और दवा के चयन के लिए अपनी फसल और पत्तियों पर दिख रहे धब्बों या कीड़ों का स्पष्ट विवरण दें।"
                )
                followups = ["बचाव के लिए क्या छिड़कें?", "जैविक विकल्प क्या है?", "कितने दिन बाद दूसरा स्प्रे करें?"]
            else:
                answer = (
                    f"🌾 **{top['crop']} — {top['disease']} (ICAR Agronomist Advisory):**\n\n"
                    f"Based on your query, here is the relevant guidance from **{top['title']}**:\n\n"
                    f"{top['content'][:500]}...\n\n"
                    f"**Next Steps:** For precise chemical dosage or organic alternatives, describe the affected plant parts or upload a clear leaf photo."
                )
                followups = ["What preventive spray is best?", "What organic remedy works?", "How often should I irrigate?"]
            return self._format_result(answer, results, followups, top["title"], top["source_url"])

        # Fallback general response
        if language == "hi":
            answer = (
                "नमस्ते! मैं आपका एग्रीसाथी कृषि सलाहकार हूँ।\n\n"
                "आप अपनी फसल (टमाटर, आलू, धान, कपास, मिर्च, सोयाबीन, गेहूं आदि) की समस्या, कीट, रोग या खाद के बारे में पूछ सकते हैं।\n\n"
                "कृपया बताएं: आपकी फसल कौन सी है और पत्तियों या तने पर क्या लक्षण दिखाई दे रहे हैं?"
            )
            followups = ["पत्तियां पीली क्यों पड़ रही हैं?", "बारिश के बाद कौन सा स्प्रे करें?", "मिर्च में पत्ती मरोड़ का इलाज"]
        else:
            answer = (
                "Hello! I am your AgriSathi agricultural companion.\n\n"
                "I can assist you across crops like Tomato, Potato, Rice, Cotton, Chilli, Soybean, Wheat, Maize, and more. "
                "You can ask about pests, disease diagnosis, chemical dosages, or fertilizer management.\n\n"
                "Which crop are you growing, and what specific symptoms have you observed?"
            )
            followups = ["Why are leaves turning yellow?", "What spray to use after heavy rain?", "How to cure chilli leaf curl?"]

        return self._format_result(answer, results, followups, "ICAR Farmer Advisory Guidelines", "https://icar.org.in")

    def _format_result(
        self,
        text: str,
        results: Optional[List[Dict[str, Any]]],
        followups: List[str],
        default_title: str,
        default_url: str
    ) -> Dict[str, Any]:
        sources = []
        if results and len(results) > 0:
            for r in results[:2]:
                sources.append({
                    "title": r.get("title", default_title),
                    "organization": r.get("source_org", "Indian Council of Agricultural Research"),
                    "url": r.get("source_url", default_url)
                })
        else:
            sources.append({
                "title": default_title,
                "organization": "ICAR - Indian Council of Agricultural Research",
                "url": default_url
            })

        return {
            "text": text,
            "sources": sources,
            "suggested_followups": followups
        }

    def generate_response(
        self,
        query: str,
        language: str = "en",
        farm_context: Optional[Dict] = None
    ) -> Dict[str, Any]:
        """
        Synthesizes a helpful, respectful, grounded agricultural response with follow-up prompts.
        Attempts Gemini AI generation if available, otherwise uses the grounded ICAR knowledge engine.
        """
        results = self.search_knowledge(query, top_k=2)

        # 1. Try Gemini generative RAG if available and network permits
        gemini_resp = self._call_gemini_if_available(query, language=language, context_chunks=results)
        if gemini_resp and "text" in gemini_resp:
            return gemini_resp

        # 2. Local grounded agronomist engine
        return self._synthesize_local_response(query, language=language, results=results)

rag_service = RAGService()

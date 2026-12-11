/**
 * Built-in words for the keyboard's word suggestions, most common first.
 * They are only a starting point: the keyboard also learns the words in the tiles and the
 * sentences the person types. Have a native speaker look over the Hindi list.
 */

const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);

export const EN_WORDS: string[] = words(`
I you the a to and is it that in of for my me please can do not what this have want need are with be on at but how
when where who why yes no thank thanks okay help now more some water food eat drink tea coffee milk hot cold pain
hurts hurt tired sleep rest toilet bath medicine doctor nurse call come go give bring take put open close turn off
light fan door window phone charger remote glasses pillow blanket bed chair wheelchair sit up down lie stand walk
hand hands leg legs foot feet arm arms head neck back chest stomach throat mouth eyes eye nose ear ears face teeth
tongue skin hair itch itchy cough breathe breathing breath swallow dry wet clean wash brush clothes shirt change
comfortable uncomfortable better worse good bad fine happy sad angry scared afraid worried sorry love like enjoy
hungry thirsty sleepy dizzy sick fever little lot too very much many again stop wait slowly slow fast quickly soon
later today tomorrow yesterday tonight morning afternoon evening night time hour minute day week home room kitchen
bathroom garden outside inside here there left right up high low loud quiet noise music song movie news paper book
read watch listen talk speak say tell ask answer understand know think remember forget feel feeling see look hear
mother father mom dad mum brother sister son daughter wife husband uncle aunt grandmother grandfather grandma
grandpa friend family everyone someone anyone nobody people man woman boy girl baby child children name
I'm I'll I've I'd don't can't won't didn't isn't it's that's what's let's you're he's she's they're we're
am was were been being will would could should may might must shall did does done get got make made let
use used try need needs wants wanted going coming gone came went stay leave start finish end begin keep hold
pull push lift move lower raise rub press hurt massage adjust straighten fix tight loose soft hard firm gentle
sit-up pour spill cup glass bottle straw spoon fork plate bowl rice roti bread dal vegetables fruit banana apple
orange juice soup sugar salt spicy sweet breakfast lunch dinner snack hungry full thirsty empty enough
oxygen mask tube machine battery charge plug switch socket cable tablet pill injection dose
today bell ring knock wake awake asleep nap dream night cover heater cooler air breeze sun shade
birthday festival prayer pray god temple puja thanks welcome sorry excuse pardon
yes no maybe sure certain true false right wrong correct mistake same different other another next last first
one two three four five six seven eight nine ten twenty hundred half quarter
with without about after before during until while because if then so also only just still even already
all any each every both either neither nothing something anything everything
who whom whose which whether
red blue green yellow white black grey gray brown pink orange purple
big small long short tall heavy light thin thick
`);

export const HI_WORDS: string[] = words(`
है मैं मुझे को में से की का के नहीं और हाँ कृपया क्या यह वह एक पर भी तो हूँ हैं था थी हो कर करो करना कीजिए
दीजिए चाहिए चाहता चाहती मेरा मेरी मेरे आप आपको आपका आपकी तुम तुम्हें हम हमें वे ये कौन कब कहाँ क्यों कैसे
कितना कितनी कितने लेकिन या अगर तब जब अब फिर यहाँ वहाँ ऊपर नीचे अंदर बाहर आगे पीछे जल्दी धीरे थोड़ा थोड़ी बहुत
ज़्यादा ज्यादा कम सब कुछ कोई कभी हमेशा आज कल अभी बाद पहले सुबह दोपहर शाम रात समय घंटा मिनट दिन हफ़्ता
पानी खाना चाय दूध कॉफ़ी दवाई दवा डॉक्टर नर्स टॉयलेट नहाना कपड़े कपड़ा तकिया कंबल बिस्तर कुर्सी पंखा बत्ती
टीवी रिमोट फ़ोन चश्मा चार्जर दरवाज़ा खिड़की कमरा रसोई घर बगीचा
दर्द ठंड गर्मी नींद आराम थकान थका थकी प्यास भूख प्यासा भूखा खुजली खाँसी साँस बुखार चक्कर उल्टी कमज़ोरी
सिर गर्दन पीठ छाती पेट गला मुँह आँख आँखें नाक कान चेहरा दाँत जीभ हाथ पैर उँगली कंधा घुटना कमर
माँ माता पिताजी पापा भैया भाई दीदी बहन बेटा बेटी पत्नी पति दादी दादा नानी नाना मामा मामी चाचा चाची बुआ
दोस्त परिवार सब लोग आदमी औरत बच्चा बच्चे नाम
आइए आओ जाइए जाओ लाइए लाओ दीजिये लीजिए बैठाइए बैठो लिटाइए उठाइए उठो खोलिए खोलो बंद चालू जलाइए बुझाइए
रुकिए रुको ठहरिए ठहरो सुनिए सुनो देखिए देखो बोलिए बोलो बताइए बताओ पूछिए पूछो समझ समझा समझिए
हिलाइए हिलाओ दबाइए दबाओ मालिश सीधा ठीक गलत सही अच्छा अच्छी बुरा खुश दुखी नाराज़ डर चिंता
लगता लगती लग रहा रही रहे जा रहा आ रहा हो रहा होता होती होगा
धन्यवाद शुक्रिया माफ़ी माफ़ कीजिए स्वागत नमस्ते प्रणाम राम जय
खाना नाश्ता दोपहर का खाना रात का खाना रोटी चावल दाल सब्ज़ी फल केला सेब संतरा जूस सूप चीनी नमक मीठा तीखा
गिलास कप चम्मच कटोरी थाली बोतल नली स्ट्रॉ
ऑक्सीजन मास्क मशीन बैटरी चार्ज स्विच तार गोली इंजेक्शन
एक दो तीन चार पाँच छह सात आठ नौ दस
लाल नीला हरा पीला सफ़ेद काला भूरा गुलाबी
बड़ा छोटा लंबा भारी हल्का मोटा पतला नरम सख़्त
कृपया
`);

/**
 * Starter vocabulary, English and Hindi.
 *
 * Labels are short (shown on tiles). Spoken text is a full, polite sentence.
 * Hindi sentences use masculine forms for the speaker; an admin can edit any of
 * them. Have a native Hindi speaker in the family proofread before real use.
 *
 * Row format: [id, emoji, English label, Hindi label, English spoken, Hindi spoken]
 */
import type { Category, Item, ItemOption } from '../core/types';

type Row = [id: string, emoji: string, en: string, hi: string, speakEn: string, speakHi: string];

interface CategoryDef {
  id: string;
  en: string;
  hi: string;
  color: string;
  emoji: string;
  rows: Row[];
}

const basics: Row[] = [
  ['yes', '👍', 'Yes', 'हाँ', 'Yes.', 'हाँ।'],
  ['no', '👎', 'No', 'नहीं', 'No.', 'नहीं।'],
  ['maybe', '🤷', 'Not sure', 'पता नहीं', 'I am not sure.', 'मुझे पक्का नहीं पता।'],
  ['ok', '👌', 'OK', 'ठीक है', 'OK.', 'ठीक है।'],
  ['thanks', '🙏', 'Thank you', 'धन्यवाद', 'Thank you.', 'धन्यवाद।'],
  ['please', '🤲', 'Please', 'कृपया', 'Please.', 'कृपया।'],
  ['stop', '✋', 'Stop', 'रुको', 'Please stop.', 'कृपया रुकिए।'],
  ['wait', '⏳', 'Wait', 'ठहरो', 'Please wait.', 'कृपया ठहरिए।'],
  ['again', '🔁', 'Again', 'फिर से', 'Please do that again.', 'कृपया फिर से कीजिए।'],
  ['more', '➕', 'More', 'और', 'A little more, please.', 'थोड़ा और दीजिए।'],
  ['enough', '✅', 'Enough', 'बस', 'That is enough.', 'बस, इतना काफ़ी है।'],
  ['wrong', '🚫', 'Not that', 'यह नहीं', 'No, not that one.', 'नहीं, यह वाला नहीं।'],
  ['understand', '💡', 'I understand', 'समझ गया', 'I understand.', 'मैं समझ गया।'],
  ['dontunderstand', '❓', "Didn't understand", 'समझ नहीं आया', 'I did not understand. Please say it again.', 'मुझे समझ नहीं आया। कृपया फिर से कहिए।'],
];

const needs: Row[] = [
  ['water', '💧', 'Water', 'पानी', 'I would like some water, please.', 'मुझे पानी चाहिए।'],
  ['food', '🍽️', 'Food', 'खाना', 'I would like to eat.', 'मुझे खाना खाना है।'],
  ['toilet', '🚽', 'Toilet', 'टॉयलेट', 'I need to use the toilet.', 'मुझे टॉयलेट जाना है।'],
  ['medicine', '💊', 'Medicine', 'दवाई', 'It is time for my medicine.', 'मुझे दवाई लेनी है।'],
  ['sleep', '😴', 'Sleep', 'सोना', 'I want to sleep.', 'मुझे सोना है।'],
  ['rest', '🛋️', 'Rest', 'आराम', 'I want to rest.', 'मुझे आराम करना है।'],
  ['bath', '🛁', 'Bath', 'नहाना', 'I would like to have a bath.', 'मुझे नहाना है।'],
  ['brush', '🪥', 'Brush teeth', 'दाँत साफ़', 'Please help me brush my teeth.', 'कृपया दाँत साफ़ करने में मदद कीजिए।'],
  ['clothes', '👕', 'Change clothes', 'कपड़े बदलें', 'I would like to change my clothes.', 'मुझे कपड़े बदलने हैं।'],
  ['glasses', '👓', 'Glasses', 'चश्मा', 'Please give me my glasses.', 'कृपया मेरा चश्मा दीजिए।'],
  ['phone', '📱', 'My phone', 'मेरा फ़ोन', 'Please bring me my phone.', 'कृपया मेरा फ़ोन दीजिए।'],
  ['charger', '🔌', 'Charger', 'चार्जर', 'Please put my phone on charge.', 'कृपया मेरा फ़ोन चार्ज पर लगा दीजिए।'],
  ['remote', '📺', 'TV remote', 'रिमोट', 'Please give me the TV remote.', 'कृपया टीवी का रिमोट दीजिए।'],
  ['drymouth', '👄', 'Dry mouth', 'मुँह सूखा', 'My mouth is dry. Please wet my lips.', 'मेरा मुँह सूख रहा है। कृपया होंठ गीले कर दीजिए।'],
];

const comfort: Row[] = [
  ['pain', '😣', 'Pain', 'दर्द', 'I am in pain.', 'मुझे दर्द हो रहा है।'],
  ['hot', '🥵', 'Too hot', 'गर्मी', 'I am too hot.', 'मुझे गर्मी लग रही है।'],
  ['cold', '🥶', 'Too cold', 'ठंड', 'I am cold.', 'मुझे ठंड लग रही है।'],
  ['itch', '🪲', 'Itchy', 'खुजली', 'I have an itch. Please scratch it for me.', 'मुझे खुजली हो रही है। कृपया खुजला दीजिए।'],
  ['pillow', '🛏️', 'Fix pillow', 'तकिया ठीक करो', 'Please adjust my pillow.', 'कृपया मेरा तकिया ठीक कर दीजिए।'],
  ['hand', '🤚', 'Move my hand', 'हाथ हिलाओ', 'Please move my hand.', 'कृपया मेरा हाथ हिला दीजिए।'],
  ['leg', '🦵', 'Move my legs', 'पैर हिलाओ', 'Please move my legs.', 'कृपया मेरे पैर हिला दीजिए।'],
  ['turn', '🔄', 'Turn me', 'करवट', 'Please turn me over.', 'कृपया मुझे करवट दिला दीजिए।'],
  ['situp', '🪑', 'Sit me up', 'बैठाओ', 'Please help me sit up.', 'कृपया मुझे बैठा दीजिए।'],
  ['liedown', '🛌', 'Lie me down', 'लिटाओ', 'Please help me lie down.', 'कृपया मुझे लिटा दीजिए।'],
  ['fanon', '🌀', 'Fan on', 'पंखा चालू', 'Please turn on the fan.', 'कृपया पंखा चालू कर दीजिए।'],
  ['fanoff', '⏹️', 'Fan off', 'पंखा बंद', 'Please turn off the fan.', 'कृपया पंखा बंद कर दीजिए।'],
  ['lighton', '💡', 'Light on', 'बत्ती जलाओ', 'Please turn on the light.', 'कृपया बत्ती जला दीजिए।'],
  ['lightoff', '🌙', 'Light off', 'बत्ती बंद', 'Please turn off the light.', 'कृपया बत्ती बंद कर दीजिए।'],
  ['blanket', '🧣', 'Cover me', 'कंबल ओढ़ाओ', 'Please cover me with a blanket.', 'कृपया मुझे कंबल ओढ़ा दीजिए।'],
  ['noblanket', '🙅', 'Remove blanket', 'कंबल हटाओ', 'Please remove the blanket.', 'कृपया कंबल हटा दीजिए।'],
];

const food: Row[] = [
  ['tea', '🍵', 'Tea', 'चाय', 'I would like some tea.', 'मुझे चाय चाहिए।'],
  ['coffee', '☕', 'Coffee', 'कॉफ़ी', 'I would like some coffee.', 'मुझे कॉफ़ी चाहिए।'],
  ['milk', '🥛', 'Milk', 'दूध', 'I would like some milk.', 'मुझे दूध चाहिए।'],
  ['juice', '🧃', 'Juice', 'जूस', 'I would like some juice.', 'मुझे जूस चाहिए।'],
  ['hungry', '😋', 'Hungry', 'भूख', 'I am hungry.', 'मुझे भूख लगी है।'],
  ['thirsty', '🥤', 'Thirsty', 'प्यास', 'I am thirsty.', 'मुझे प्यास लगी है।'],
  ['rice', '🍚', 'Rice', 'चावल', 'I would like some rice.', 'मुझे चावल चाहिए।'],
  ['roti', '🫓', 'Roti', 'रोटी', 'I would like some roti.', 'मुझे रोटी चाहिए।'],
  ['dal', '🥣', 'Dal', 'दाल', 'I would like some dal.', 'मुझे दाल चाहिए।'],
  ['sabzi', '🥦', 'Vegetables', 'सब्ज़ी', 'I would like some vegetables.', 'मुझे सब्ज़ी चाहिए।'],
  ['fruit', '🍎', 'Fruit', 'फल', 'I would like some fruit.', 'मुझे फल चाहिए।'],
  ['soup', '🍲', 'Soup', 'सूप', 'I would like some soup.', 'मुझे सूप चाहिए।'],
  ['sweet', '🍬', 'Something sweet', 'मीठा', 'I would like something sweet.', 'मुझे कुछ मीठा चाहिए।'],
  ['slowly', '🐢', 'Feed slowly', 'धीरे खिलाओ', 'Please feed me slowly.', 'कृपया धीरे-धीरे खिलाइए।'],
  ['toohotfood', '🔥', 'Too hot', 'बहुत गरम', 'This is too hot.', 'यह बहुत गरम है।'],
  ['toocoldfood', '🧊', 'Too cold', 'बहुत ठंडा', 'This is too cold.', 'यह बहुत ठंडा है।'],
  ['nomore', '🛑', 'No more', 'और नहीं', 'No more, thank you.', 'और नहीं, धन्यवाद।'],
];

const feelings: Row[] = [
  ['happy', '😊', 'Happy', 'खुश', 'I am happy.', 'मैं खुश हूँ।'],
  ['sad', '😢', 'Sad', 'उदास', 'I am feeling sad.', 'मुझे उदासी महसूस हो रही है।'],
  ['tired', '🥱', 'Tired', 'थका हुआ', 'I am tired.', 'मैं थक गया हूँ।'],
  ['scared', '😨', 'Scared', 'डर', 'I am scared.', 'मुझे डर लग रहा है।'],
  ['frustrated', '😤', 'Frustrated', 'झुँझलाहट', 'I am feeling frustrated.', 'मुझे झुँझलाहट हो रही है।'],
  ['worried', '😟', 'Worried', 'चिंता', 'I am worried.', 'मुझे चिंता हो रही है।'],
  ['bored', '😐', 'Bored', 'ऊब', 'I am bored.', 'मैं ऊब रहा हूँ।'],
  ['lonely', '🫂', 'Lonely', 'अकेलापन', 'I am feeling lonely. Please sit with me.', 'मुझे अकेलापन लग रहा है। कृपया मेरे पास बैठिए।'],
  ['love', '❤️', 'I love you', 'प्यार', 'I love you.', 'मैं आपसे प्यार करता हूँ।'],
  ['sorry', '🙇', 'Sorry', 'माफ़ करना', 'I am sorry.', 'मुझे माफ़ कीजिए।'],
  ['good', '🙂', 'Feeling good', 'अच्छा', 'I am feeling good today.', 'आज मैं अच्छा महसूस कर रहा हूँ।'],
  ['notgood', '🤒', 'Not well', 'तबीयत ठीक नहीं', 'I am not feeling well.', 'मेरी तबीयत ठीक नहीं है।'],
  ['proud', '🌟', 'Proud of you', 'गर्व', 'I am proud of you.', 'मुझे आप पर गर्व है।'],
];

const talk: Row[] = [
  ['hello', '👋', 'Hello', 'नमस्ते', 'Hello.', 'नमस्ते।'],
  ['goodmorning', '🌅', 'Good morning', 'सुप्रभात', 'Good morning.', 'सुप्रभात।'],
  ['goodnight', '🌃', 'Good night', 'शुभ रात्रि', 'Good night.', 'शुभ रात्रि।'],
  ['howare', '🙂', 'How are you?', 'आप कैसे हैं?', 'How are you?', 'आप कैसे हैं?'],
  ['fine', '😌', 'I am fine', 'मैं ठीक हूँ', 'I am fine.', 'मैं ठीक हूँ।'],
  ['time', '🕒', 'What time?', 'समय?', 'What time is it?', 'क्या समय हुआ है?'],
  ['who', '🚪', 'Who is it?', 'कौन है?', 'Who is it?', 'कौन है?'],
  ['where', '📍', 'Where is it?', 'कहाँ है?', 'Where is it?', 'वह कहाँ है?'],
  ['saysomething', '🗣️', 'Let me speak', 'कुछ कहना है', 'I want to say something. Please wait for me.', 'मुझे कुछ कहना है। कृपया रुकिए।'],
  ['letfinish', '⌛', 'Let me finish', 'पूरा करने दो', 'Please let me finish.', 'कृपया मुझे बात पूरी करने दीजिए।'],
  ['speakslow', '🐌', 'Speak slowly', 'धीरे बोलो', 'Please speak slowly.', 'कृपया धीरे बोलिए।'],
  ['cannothear', '🦻', "Can't hear", 'सुनाई नहीं', 'I cannot hear you.', 'मुझे सुनाई नहीं दे रहा।'],
  ['notnow', '🚷', 'Not now', 'अभी नहीं', 'Not now, please.', 'अभी नहीं, कृपया।'],
  ['later', '🕐', 'Later', 'बाद में', 'Let us do it later.', 'इसे बाद में करते हैं।'],
  ['thankscare', '💐', 'Thank you for caring', 'शुक्रिया', 'Thank you for taking care of me.', 'मेरा ध्यान रखने के लिए धन्यवाद।'],
];

const actions: Row[] = [
  ['come', '🫴', 'Come here', 'यहाँ आओ', 'Please come here.', 'कृपया यहाँ आइए।'],
  ['stay', '🧍', 'Stay with me', 'साथ रहो', 'Please stay with me.', 'कृपया मेरे पास रहिए।'],
  ['alone', '🤫', 'Leave me alone', 'अकेला छोड़ो', 'I would like to be alone for a while.', 'मुझे थोड़ी देर अकेला रहना है।'],
  ['talkme', '💬', 'Talk to me', 'बात करो', 'Please talk to me.', 'कृपया मुझसे बात कीजिए।'],
  ['read', '📖', 'Read to me', 'पढ़कर सुनाओ', 'Please read to me.', 'कृपया मुझे पढ़कर सुनाइए।'],
  ['music', '🎵', 'Play music', 'गाने', 'Please play some music.', 'कृपया कुछ गाने चला दीजिए।'],
  ['bhajan', '🕉️', 'Prayers', 'भजन', 'Please play devotional music.', 'कृपया भजन चला दीजिए।'],
  ['tv', '📺', 'Turn on TV', 'टीवी', 'Please turn on the TV.', 'कृपया टीवी चालू कर दीजिए।'],
  ['news', '📰', 'News', 'समाचार', 'Please put on the news.', 'कृपया समाचार लगा दीजिए।'],
  ['openwindow', '🪟', 'Open window', 'खिड़की खोलो', 'Please open the window.', 'कृपया खिड़की खोल दीजिए।'],
  ['closewindow', '🔒', 'Close window', 'खिड़की बंद', 'Please close the window.', 'कृपया खिड़की बंद कर दीजिए।'],
  ['outside', '🌳', 'Take me outside', 'बाहर ले चलो', 'Please take me outside.', 'कृपया मुझे बाहर ले चलिए।'],
  ['callsomeone', '📞', 'Make a call', 'फ़ोन करो', 'Please call someone for me.', 'कृपया मेरे लिए किसी को फ़ोन कीजिए।'],
  ['videocall', '🎥', 'Video call', 'वीडियो कॉल', 'I would like to make a video call.', 'मुझे वीडियो कॉल करनी है।'],
  ['callfamily', '👨‍👩‍👧', 'Call family', 'घरवालों को बुलाओ', 'Please call my family.', 'कृपया घरवालों को बुलाइए।'],
];

const urgent: Row[] = [
  ['needhelp', '🆘', 'I need help', 'मदद चाहिए', 'I need help right now.', 'मुझे अभी मदद चाहिए।'],
  ['breathe', '😮‍💨', "Can't breathe well", 'साँस की तकलीफ़', 'I am having trouble breathing. Please come now.', 'मुझे साँस लेने में तकलीफ़ हो रही है। कृपया अभी आइए।'],
  ['machine', '🫁', 'Check breathing machine', 'साँस की मशीन', 'Please check my breathing machine.', 'कृपया मेरी साँस की मशीन देखिए।'],
  ['choking', '⚠️', 'Choking', 'गले में अटका', 'Something is stuck in my throat. Please help.', 'मेरे गले में कुछ अटक गया है। कृपया मदद कीजिए।'],
  ['severepain', '🔴', 'Severe pain', 'बहुत तेज़ दर्द', 'I am in severe pain.', 'मुझे बहुत तेज़ दर्द हो रहा है।'],
  ['doctor', '🩺', 'Call doctor', 'डॉक्टर', 'Please call the doctor.', 'कृपया डॉक्टर को बुलाइए।'],
  ['ambulance', '🚑', 'Ambulance', 'एम्बुलेंस', 'Please call an ambulance.', 'कृपया एम्बुलेंस बुलाइए।'],
  ['unsafe', '🛟', 'I am not safe', 'सुरक्षित नहीं', 'I am not safe. Please come and check on me.', 'मैं सुरक्षित नहीं हूँ। कृपया आकर देखिए।'],
];

/** Single words for the sentence builder. Spoken text is the label itself. */
const words: Row[] = [
  ['w_i', '', 'I', 'मैं', 'I', 'मैं'],
  ['w_me', '', 'me', 'मुझे', 'me', 'मुझे'],
  ['w_you', '', 'you', 'आप', 'you', 'आप'],
  ['w_want', '', 'want', 'चाहिए', 'want', 'चाहिए'],
  ['w_need', '', 'need', 'ज़रूरत है', 'need', 'ज़रूरत है'],
  ['w_dont', '', "don't", 'नहीं', "don't", 'नहीं'],
  ['w_more', '', 'more', 'ज़्यादा', 'more', 'ज़्यादा'],
  ['w_less', '', 'less', 'कम', 'less', 'कम'],
  ['w_little', '', 'a little', 'थोड़ा', 'a little', 'थोड़ा'],
  ['w_please', '', 'please', 'कृपया', 'please', 'कृपया'],
  ['w_now', '', 'now', 'अभी', 'now', 'अभी'],
  ['w_later', '', 'later', 'बाद में', 'later', 'बाद में'],
  ['w_and', '', 'and', 'और', 'and', 'और'],
  ['w_with', '', 'with', 'साथ', 'with', 'साथ'],
  ['w_this', '', 'this', 'यह', 'this', 'यह'],
  ['w_that', '', 'that', 'वह', 'that', 'वह'],
  ['w_can', '', 'can', 'सकते हैं', 'can', 'सकते हैं'],
  ['w_come', '', 'come', 'आइए', 'come', 'आइए'],
  ['w_give', '', 'give', 'दीजिए', 'give', 'दीजिए'],
  ['w_bring', '', 'bring', 'लाइए', 'bring', 'लाइए'],
  ['w_today', '', 'today', 'आज', 'today', 'आज'],
  ['w_tomorrow', '', 'tomorrow', 'कल', 'tomorrow', 'कल'],
];

const CATEGORY_DEFS: CategoryDef[] = [
  { id: 'basics', en: 'Basics', hi: 'ज़रूरी बातें', color: '#1565c0', emoji: '💬', rows: basics },
  { id: 'needs', en: 'Needs', hi: 'ज़रूरतें', color: '#2e7d32', emoji: '🧺', rows: needs },
  { id: 'comfort', en: 'Comfort', hi: 'आराम', color: '#6a1b9a', emoji: '🛏️', rows: comfort },
  { id: 'food', en: 'Food and drink', hi: 'खाना-पीना', color: '#bf360c', emoji: '🍵', rows: food },
  { id: 'feelings', en: 'Feelings', hi: 'भावनाएँ', color: '#ad1457', emoji: '💗', rows: feelings },
  { id: 'talk', en: 'Talk', hi: 'बातचीत', color: '#455a64', emoji: '🗣️', rows: talk },
  { id: 'actions', en: 'Do for me', hi: 'मेरे लिए करें', color: '#00695c', emoji: '🙋', rows: actions },
  { id: 'urgent', en: 'Urgent', hi: 'ज़रूरी मदद', color: '#b71c1c', emoji: '🚨', rows: urgent },
  { id: 'words', en: 'Build a sentence', hi: 'वाक्य बनाएँ', color: '#3949ab', emoji: '🧩', rows: words },
  { id: 'choose', en: 'Choose', hi: 'चुनें', color: '#6d4c41', emoji: '🎨', rows: [] },
  { id: 'people', en: 'People', hi: 'लोग', color: '#00838f', emoji: '👥', rows: [] },
];

/** Items on the first 20 positions give the new-install ranking prior. */
export const STARTER_ORDER: string[] = [
  'yes', 'no', 'water', 'pain', 'toilet', 'tea', 'food', 'medicine', 'hot', 'cold',
  'turn', 'situp', 'thanks', 'stop', 'wait', 'sleep', 'fanon', 'lighton', 'tired', 'come',
];

export const DEFAULT_PINNED = ['yes', 'no'];

/**
 * Starter guesses of what is usually said next, best first. They only help on a new install and
 * for phrases he has said few times: his own history replaces them after about 8 uses
 * (see ranking.ts). Plain guesses, not medical advice. A native speaker or his carers may
 * know better; edit freely.
 */
export const STARTER_FOLLOWUPS: Record<string, string[]> = {
  pain: ['medicine', 'turn', 'pillow'],
  severepain: ['medicine', 'turn'],
  water: ['thanks', 'more'],
  thirsty: ['water'],
  drymouth: ['water'],
  food: ['water', 'thanks'],
  hungry: ['food', 'water'],
  tea: ['thanks'],
  coffee: ['thanks'],
  medicine: ['water', 'thanks'],
  toilet: ['thanks', 'clothes'],
  hot: ['fanon', 'blanket'],
  cold: ['blanket', 'fanoff'],
  turn: ['pillow', 'thanks'],
  situp: ['pillow', 'thanks'],
  liedown: ['pillow', 'blanket'],
  tired: ['sleep', 'rest'],
  sleep: ['lightoff', 'goodnight'],
};

interface ChoiceDef {
  id: string;
  emoji: string;
  en: string;
  hi: string;
  options: { id: string; swatch?: string; en: string; hi: string; speakEn: string; speakHi: string }[];
}

const CHOICES: ChoiceDef[] = [
  {
    id: 'c_pillow', emoji: '🛏️', en: 'Pillow', hi: 'तकिया',
    options: [
      { id: 'blue', swatch: '#1e88e5', en: 'Blue pillow', hi: 'नीला तकिया', speakEn: 'Please give me the blue pillow.', speakHi: 'कृपया नीला तकिया दीजिए।' },
      { id: 'white', swatch: '#eeeeee', en: 'White pillow', hi: 'सफ़ेद तकिया', speakEn: 'Please give me the white pillow.', speakHi: 'कृपया सफ़ेद तकिया दीजिए।' },
      { id: 'grey', swatch: '#9e9e9e', en: 'Grey pillow', hi: 'स्लेटी तकिया', speakEn: 'Please give me the grey pillow.', speakHi: 'कृपया स्लेटी तकिया दीजिए।' },
      { id: 'soft', en: 'Soft pillow', hi: 'नरम तकिया', speakEn: 'Please give me the soft pillow.', speakHi: 'कृपया नरम तकिया दीजिए।' },
      { id: 'firm', en: 'Firm pillow', hi: 'सख़्त तकिया', speakEn: 'Please give me the firm pillow.', speakHi: 'कृपया सख़्त तकिया दीजिए।' },
    ],
  },
  {
    id: 'c_position', emoji: '🛌', en: 'Position', hi: 'लेटने का तरीका',
    options: [
      { id: 'headhigh', en: 'Head up high', hi: 'सिर ऊँचा', speakEn: 'Please raise my head high.', speakHi: 'कृपया मेरा सिर ऊँचा कर दीजिए।' },
      { id: 'headlittle', en: 'Head up a little', hi: 'सिर थोड़ा ऊँचा', speakEn: 'Please raise my head a little.', speakHi: 'कृपया मेरा सिर थोड़ा ऊँचा कर दीजिए।' },
      { id: 'flat', en: 'Lie flat', hi: 'सीधा लिटाओ', speakEn: 'Please lay me flat.', speakHi: 'कृपया मुझे सीधा लिटा दीजिए।' },
      { id: 'left', en: 'Turn to left', hi: 'बाईं करवट', speakEn: 'Please turn me to my left side.', speakHi: 'कृपया मुझे बाईं करवट दिला दीजिए।' },
      { id: 'right', en: 'Turn to right', hi: 'दाईं करवट', speakEn: 'Please turn me to my right side.', speakHi: 'कृपया मुझे दाईं करवट दिला दीजिए।' },
    ],
  },
  {
    id: 'c_tea', emoji: '🍵', en: 'Tea style', hi: 'चाय कैसी',
    options: [
      { id: 'milk', en: 'Milk tea', hi: 'दूध वाली चाय', speakEn: 'I would like milk tea.', speakHi: 'मुझे दूध वाली चाय चाहिए।' },
      { id: 'black', en: 'Black tea', hi: 'काली चाय', speakEn: 'I would like black tea.', speakHi: 'मुझे काली चाय चाहिए।' },
      { id: 'green', en: 'Green tea', hi: 'ग्रीन टी', speakEn: 'I would like green tea.', speakHi: 'मुझे ग्रीन टी चाहिए।' },
      { id: 'nosugar', en: 'No sugar', hi: 'बिना चीनी', speakEn: 'No sugar in my tea, please.', speakHi: 'चाय में चीनी नहीं डालिए।' },
      { id: 'lesssugar', en: 'Less sugar', hi: 'कम चीनी', speakEn: 'Less sugar in my tea, please.', speakHi: 'चाय में कम चीनी डालिए।' },
    ],
  },
  {
    id: 'c_fan', emoji: '🌀', en: 'Fan speed', hi: 'पंखे की गति',
    options: [
      { id: 'low', en: 'Fan low', hi: 'धीमा', speakEn: 'Please put the fan on low.', speakHi: 'कृपया पंखा धीमा कर दीजिए।' },
      { id: 'medium', en: 'Fan medium', hi: 'मध्यम', speakEn: 'Please put the fan on medium.', speakHi: 'कृपया पंखा मध्यम कर दीजिए।' },
      { id: 'high', en: 'Fan high', hi: 'तेज़', speakEn: 'Please put the fan on high.', speakHi: 'कृपया पंखा तेज़ कर दीजिए।' },
    ],
  },
  {
    id: 'c_light', emoji: '💡', en: 'Light', hi: 'रोशनी',
    options: [
      { id: 'bright', en: 'Bright light', hi: 'तेज़ रोशनी', speakEn: 'Please make the light bright.', speakHi: 'कृपया तेज़ रोशनी कर दीजिए।' },
      { id: 'dim', en: 'Dim light', hi: 'हल्की रोशनी', speakEn: 'Please dim the light.', speakHi: 'कृपया हल्की रोशनी कर दीजिए।' },
      { id: 'lamp', en: 'Night lamp', hi: 'नाइट लैंप', speakEn: 'Please switch on the night lamp only.', speakHi: 'कृपया सिर्फ़ नाइट लैंप जलाइए।' },
      { id: 'off', en: 'All off', hi: 'सब बंद', speakEn: 'Please switch off all the lights.', speakHi: 'कृपया सारी बत्तियाँ बंद कर दीजिए।' },
    ],
  },
];

export interface StarterData {
  categories: Category[];
  items: Item[];
  options: ItemOption[];
}

/** `now` is the updatedAt of every row. 0 (the default) marks pristine rows that never overwrite edits. */
export function buildStarter(now: number = 0): StarterData {
  const categories: Category[] = [];
  const items: Item[] = [];
  const options: ItemOption[] = [];

  CATEGORY_DEFS.forEach((c, ci) => {
    categories.push({
      id: c.id,
      names: { en: c.en, hi: c.hi },
      color: c.color,
      emoji: c.emoji,
      position: ci,
      hidden: false,
      updatedAt: now,
    });
    c.rows.forEach(([id, emoji, en, hi, speakEn, speakHi], i) => {
      items.push({
        id,
        categoryId: c.id,
        kind: c.id === 'words' ? 'word' : 'phrase',
        labels: { en, hi },
        speak: { en: speakEn, hi: speakHi },
        audio: {},
        emoji: emoji || undefined,
        pinned: DEFAULT_PINNED.includes(id),
        position: i,
        hidden: false,
        updatedAt: now,
      });
    });
  });

  CHOICES.forEach((c, i) => {
    items.push({
      id: c.id,
      categoryId: 'choose',
      kind: 'choice',
      labels: { en: c.en, hi: c.hi },
      speak: { en: c.en, hi: c.hi },
      audio: {},
      emoji: c.emoji,
      pinned: false,
      position: i,
      hidden: false,
      updatedAt: now,
    });
    c.options.forEach((o, j) => {
      options.push({
        id: `${c.id}:${o.id}`,
        itemId: c.id,
        labels: { en: o.en, hi: o.hi },
        speak: { en: o.speakEn, hi: o.speakHi },
        audio: {},
        swatch: o.swatch,
        position: j,
        updatedAt: now,
      });
    });
  });

  return { categories, items, options };
}

"""Compose the longer series from bilingual scenes and original examples.

Mix the frames independently at each level. The listening example at L3
and the case used to illustrate the response are specific to each scene.
"""
from pathlib import Path


DETAILS = {}
for line in Path(__file__).with_name("details.txt").read_text(encoding="utf-8").splitlines():
    scene_id, text, translation, note, example = line.split("|")
    DETAILS[scene_id] = ((text, translation, note), example)


def materials(scene, targets):
    n = scene["index"]
    a, b, c = targets
    A, B, C = [row[1] for row in scene["actions"]]
    task, zh, issue, reason = [scene[key] for key in ("task", "zh", "issue", "reason")]
    lead = issue[0].upper() + issue[1:]
    middle, example = DETAILS[scene["id"]]
    first = [
        (f"I usually {a}.", f"我通常会{A}。", "频率副词与一般现在时"),
        (f"Should I {a} first?", f"我应该先{A}吗？", "情态动词引导疑问句"),
        (f"I'll {a} first.", f"我会先{A}。", "将来时缩读"),
        (f"Let me {a}.", f"让我来{A}吧。", "let 加动词原形"),
        (f"Why should I {a}?", f"我为什么要{A}？", "特殊疑问句"),
        (f"I need to {a}.", f"我需要{A}。", "不定式与弱读"),
        (f"I always {a} first.", f"我总是先{A}。", "频率副词与时间顺序"),
        (f"Did I {a}?", f"我{A}了吗？", "一般过去时疑问句"),
        (f"I'd better {a}.", f"我最好{A}。", "had better 的缩读"),
    ][n % 9]
    second = [
        (f"Could you show me how to {b}?", f"能教教我如何{B}吗？", "疑问词加不定式"),
        (f"I was advised to {b} as well.", f"也有人建议我{B}。", "被动语态和不定式"),
        (f"My next step would be to {b}.", f"我下一步会{B}。", "不定式作表语"),
        (f"Do I really need to {b} every time?", f"我真的每次都需要{B}吗？", "一般疑问句与强调副词"),
        (f"This time I made sure to {b}.", f"这次我特意做到了{B}。", "一般过去时与不定式"),
        (f"How long does it take to {b}?", f"{B}需要多长时间？", "形式主语与特殊疑问句"),
        (f"I didn't realise how important it was to {b}.", f"我原来没意识到{B}有多重要。", "宾语从句和形式主语"),
        (f"Someone reminded me to {b} this morning.", f"今天早上有人提醒我{B}。", "宾语补足语与时间状语"),
        (f"That was when I decided to {b}.", f"我就是那时决定{B}的。", "when 引导表语从句"),
        (f"I'd like to learn how to {b}.", f"我想学一学如何{B}。", "缩读和疑问词加不定式"),
        (f"It would be a mistake to forget to {b}.", f"忘记{B}就不妥了。", "形式主语与两层不定式"),
    ][(n * 3 + 1) % 11]
    fourth = [
        (f"Given that {issue}, I think it makes sense to {a} before I {b}.",
         f"考虑到{reason}，我认为在{B}之前先{A}是有道理的。", "原因和时间状语从句"),
        (f"It was only after I decided to {a} that I began to understand why I also needed to {b}.",
         f"我决定{A}后，才开始明白为什么还需要{B}。", "强调结构和宾语从句"),
        (f"If I had to give someone advice about {task}, I would explain how to {a} and when to {b}.",
         f"如果我要就{zh}提供建议，我会讲讲如何{A}以及何时{B}。", "假设条件和并列疑问词"),
        (f"Once I learnt that {issue}, I made a point of taking the time to {a} and {b}.",
         f"得知{reason}后，我特意花时间{A}并{B}。", "时间状语、宾语从句和动名词"),
        (f"What matters most when {task} is knowing how to {a} and deciding when it would be best to {b}.",
         f"{zh}时，最重要的是知道如何{A}，并判断何时{B}最合适。", "主语从句和并列动名词"),
        (f"Although it took me a while to learn how to {a}, I soon realised I would also have to {b}.",
         f"虽然我花了一阵子才学会如何{A}，但我很快意识到还得{B}。", "让步状语和宾语从句"),
        (f"The reason I always try to {a} and {b} is that I know from experience that {issue}.",
         f"我总会尽量{A}并{B}，因为经验告诉我{reason}。", "定语、表语和宾语从句"),
        (f"Would it be easier for me to {c} if I took a little more time to {a} and {b}?",
         f"如果我多花点时间{A}并{B}，{C}会不会容易些？", "疑问句中的假设条件"),
    ][(n + n // 10) % 8]
    fifth = [
        (f"Although I was aware that {issue}, it was only when I started to {a} and {b} that I understood how best to {c}.",
         f"虽然我知道{reason}，但直到开始{A}并{B}时，我才明白怎样才能最好地{C}。", "让步、强调结构与间接疑问"),
        (f"When I was asked to explain how I would {c}, I pointed out that {issue}, which is why I always try to {a} and {b}.",
         f"有人问我打算如何{C}，我指出{reason}，所以我总会尽量{A}并{B}。", "被动、宾语从句和非限制性定语从句"),
        (f"If I were writing a guide to {task}, I would explain why it helps to {a} and {b}, particularly in view of the fact that {issue}.",
         f"如果我要写一份关于{zh}的指南，我会解释{A}和{B}有什么帮助，尤其考虑到{reason}这一点。", "虚拟条件、间接疑问和同位语从句"),
        (f"The fact that {issue} has made me think more carefully about how I can {a} and {b} the next time I find myself {task}.",
         f"{reason}这一事实让我更仔细地思考，下次{zh}时我可以怎样{A}并{B}。", "同位语从句、宾语从句和分词补语"),
        (f"Knowing that {issue}, I would be reluctant to skip either of the two steps I take when {task}, namely to {a} and to {b}.",
         f"我知道{reason}，所以{zh}时，我不愿省去两个步骤中的任何一个，也就是{A}和{B}。", "分词状语、定语从句和并列不定式"),
        (f"Had I known that {issue}, I would have taken the trouble to {a} and {b} instead of simply hoping that everything would go according to plan.",
         f"如果早知道{reason}，我一定会不嫌麻烦地{A}并{B}，而不会一味盼着一切都按计划进行。", "过去虚拟语气倒装和动名词"),
        (f"One lesson I have learnt from {task} is that, however busy I may be, I still need to {a} and {b} if I hope to {c}.",
         f"我从{zh}中学到的一点是，无论多忙，要想{C}，仍需{A}并{B}。", "定语、表语、让步和条件从句"),
        (f"Anyone who has tried {task} will understand why I prefer to {a} and {b} rather than risk overlooking the possibility that {issue}.",
         f"尝试过{zh}的人都会明白，我之所以更愿意{A}并{B}，是因为我不想忽略{reason}这种可能性。", "定语从句、间接疑问和同位语从句"),
        (f"Suppose I wanted to show a friend how to {c} when {task}. I would first explain why I {a} and {b}, bearing in mind that {issue}.",
         f"假设我想教朋友在{zh}时如何{C}。考虑到{reason}，我会先解释自己为什么{A}并{B}。", "假设、时间状语与分词结构"),
    ][(n * 2 + n // 9) % 9]
    oral = [
        (1, f"What would you do first when {task}?",
         f"I'd probably {a} first. The thing is, {issue}. I'd also {b}, which I think would help me {c}."),
        (2, f"Describe a challenge you might face when {task}.",
         f"The first thing that comes to mind is that {issue}. {example} So if it were up to me, I'd {a} and {b}. I think that would make it a lot easier to {c}."),
        (1, f"Do you think {task} takes much planning?",
         f"Yes, especially if I want to {c}. I'd need to {a} and {b}. After all, {issue}."),
        (2, f"Describe how you would go about {task}.",
         f"I'd start with two things. First, I'd {a}. Then I'd {b}. The main reason is that {issue}. {example} For me, the aim would be to {c}."),
        (1, f"What do you find most important about {task}?",
         f"For me, the main thing is to {c}. Since {issue}, I'd make sure to {a} and {b}."),
        (2, f"Describe a practical lesson you could learn from {task}.",
         f"I suppose I'd learn to think ahead. {lead}. {example} That's why I'd {a} first and then {b}. In the long run, I'd like to be able to {c}."),
        (1, f"Would you find {task} difficult?",
         f"A bit, because {issue}. But if I could {a} and {b}, I think I'd have a pretty good chance of being able to {c}."),
    ][n % 7]
    writing = [
        (f"{zh}时，我会先{A}，然后{B}。考虑到{reason}，我也会尽量{C}。",
         f"When {task}, I {a} first and then {b}. Given that {issue}, I also try to {c}."),
        (f"由于{reason}，{zh}时我会特意{A}并{B}。这有助于我{C}。",
         f"Since {issue}, I make a point of taking time to {a} and {b} when {task}. This helps me {c}."),
        (f"{reason}。正因如此，{zh}时，我会尽量{A}和{B}，以便{C}。",
         f"{lead}. That is why I try to {a} and {b} when {task}, so that I can {c}."),
        (f"要想在{zh}时{C}，我得先{A}，还得{B}。毕竟，{reason}。",
         f"If I want to {c} when {task}, I need to {a} first and also {b}. After all, {issue}."),
    ][(n // 2) % 4]
    if n % 2:
        prompt = f"CET-6 中译英 · 译出「{writing[0]}」"
        model = writing[1]
    else:
        prompt = f"IELTS Task 2 微段落 · 用 60–120 词说明{zh}可能遇到的困难。用一个具体例子解释你会采取的两项措施及其目的。"
        model = [
            f"One challenge I would face when {task} is that {issue}. {example} My first response would be to {a}. I would then {b}, since one precaution alone might not be enough. Taken together, these two steps would put me in a much better position to {c}.",
            f"An important consideration when {task} is that {issue}. {example} In order to {c}, I would begin by taking two practical steps. First, I would {a}. I would then {b}. The advantage of having a clear plan is that I can act on what I learn at each stage.",
            f"Imagine that I am {task}. The difficulty is that {issue}. {example} In these circumstances, it would be sensible for me to {a} before I {b}. I would judge the success of this approach by whether it actually helped me {c}, even if the process took longer than expected.",
            f"To {c} when {task}, I would have to take account of a practical difficulty. {lead}. {example} For this reason, I would {a} and then {b}. Both steps require some effort, but I would prefer to invest that time early on while I can still adjust my plans.",
            f"The aim of my approach to {task} would be to {c}. This is not always straightforward, as {issue}. {example} With this in mind, I would first {a}. The next step would be to {b}. I could then review the result and decide whether any further action was necessary.",
        ][(n // 2 + n // 10) % 5]
    return [first, second, middle, fourth, fifth], oral, (prompt, model)

import { careerFields, jobPositions, seedId } from './catalog.ts'
import type { BankQuestion, Category, Difficulty } from './contracts.ts'

type Prompt = [difficulty: Difficulty, text: string, expectedAnswerPoints?: string[]]
type RolePrompt = [category: 'technical' | 'situational', competency: string, ...prompt: Prompt]

function entry(
  category: Category,
  [difficulty, text, expectedAnswerPoints]: Prompt,
  careerFieldId: string | null = null,
  jobPositionId: string | null = null,
  competency: string | null = null,
): BankQuestion {
  return {
    id: seedId('question', text),
    careerFieldId,
    jobPositionId,
    category,
    competency,
    difficulty,
    experienceLevel: null,
    text,
    expectedAnswerPoints,
  }
}

const general: Prompt[] = [
  ['beginner', 'What drew you to this role, and what is one experience that confirmed your interest?'],
  ['beginner', 'Which skill would you bring to this role on your first day? Give a brief example.'],
  ['beginner', 'What did you learn from a class, project, or job that you expect to use in this role?'],
  ['beginner', 'What would you most like to learn in your first three months in this role?'],
  ['beginner', 'Which part of your background best prepares you for the responsibilities of this role?'],
  ['intermediate', 'How would you introduce your background to someone unfamiliar with your area of work?'],
  ['intermediate', 'Which responsibility in this role interests you most, and what have you done to prepare for it?'],
  ['intermediate', 'What is one area where you are improving, and how do you know you are making progress?'],
  ['intermediate', 'Describe a realistic goal you would set for yourself in the first six months of this role.'],
  ['intermediate', 'How have your recent choices about work or study prepared you for this next step?'],
  ['advanced', 'How would you define success in this role if your team had priorities you had not anticipated?'],
  ['advanced', 'What habits help you stay effective when the responsibilities of a role begin to change?'],
  ['advanced', 'What would make you reconsider a professional goal you have been working toward?'],
  ['advanced', 'How would you explain the most consequential professional decision you have made so far?'],
  ['advanced', 'Which strengths would you rely on during a transition to unfamiliar responsibilities, and where would you seek support?'],
]

const hr: Prompt[] = [
  ['beginner', 'What do you look for in a team that helps you ask questions and learn?'],
  ['beginner', 'How do you let a teammate know you need help meeting a commitment?'],
  ['beginner', 'How do you prefer to receive feedback when learning a new task?'],
  ['beginner', 'What does being dependable at work mean to you?'],
  ['beginner', 'How would you prepare for a first conversation with a new manager?'],
  ['intermediate', 'How would you raise a disagreement with a supervisor while keeping the conversation productive?'],
  ['intermediate', 'A colleague often gives you vague feedback. How would you make it easier for them to be specific?'],
  ['intermediate', 'How would you tell your team that your workload is too high for you to meet current commitments?'],
  ['intermediate', 'What would you do if a team norm made it harder for new members to contribute?'],
  ['intermediate', 'What helps you stay accountable when part of your work depends on decisions outside your control?'],
  ['advanced', 'How would you give difficult feedback to someone whose cooperation you still need?'],
  ['advanced', 'How would you rebuild trust after your team missed an important commitment?'],
  ['advanced', 'How would you handle a recurring conflict between an unwritten team expectation and a documented process?'],
  ['advanced', 'How would you make sure quieter team members influence a difficult group decision?'],
  ['advanced', 'How would you address inconsistent expectations for similar work across two teams?'],
]

const behavioral: Prompt[] = [
  ['beginner', 'Describe a time you asked for feedback and acted on it. What changed afterward?'],
  ['beginner', 'Tell me about a time you learnt a new tool or process. What did you do when you got stuck?'],
  ['beginner', 'Describe an occasion when you helped a group get organized. What did you personally contribute?'],
  ['beginner', 'Tell me about a mistake you noticed in your own work. How did you respond?'],
  ['beginner', 'Describe how you managed two commitments that needed your attention on the same day.'],
  ['intermediate', 'Think of a time you disagreed about the approach to a project. How did the group move forward?'],
  ['intermediate', 'Describe a task that changed after you already started. What did you adjust and what was the outcome?'],
  ['intermediate', 'Tell me about an expectation you misunderstood. How did you repair the misunderstanding?'],
  ['intermediate', 'Give an example of making complex information easier for someone else to use.'],
  ['intermediate', 'Tell me about a time you could not deliver everything requested. How did you decide what to keep?'],
  ['advanced', 'Describe a decision you had to make with conflicting evidence. What did you learn when you reviewed the result?'],
  ['advanced', 'Tell me about a recurring problem you improved instead of fixing only once. How did you check whether the change lasted?'],
  ['advanced', 'Give an example of coordinating people with competing priorities. How did you secure agreement on the next step?'],
  ['advanced', 'Describe a result you initially thought was successful. What later evidence made you change your view?'],
  ['advanced', 'Tell me about a time when raising a concern felt uncomfortable but necessary. How did you handle the conversation?'],
]

const situational: Prompt[] = [
  ['beginner', 'A teammate is unavailable and you receive a task you have never done before. What would you do first?'],
  ['beginner', 'The instructions for a task leave out an important detail. How would you clarify it?'],
  ['beginner', 'You find a typo in a shared draft shortly before it is due. How would you handle it?'],
  ['beginner', 'Two teammates need your help at the same time. How would you decide what to do?'],
  ['beginner', 'You are asked to present a short update earlier than planned. How would you prepare?'],
  ['intermediate', 'A deadline is approaching, but the information you need has not arrived. How would you proceed?'],
  ['intermediate', 'A colleague asks you to share material that may be confidential. What would you do?'],
  ['intermediate', 'Your team identifies a problem during a handoff. How would you prevent the next team from repeating it?'],
  ['intermediate', 'Two reliable sources give you different answers. How would you decide what can be used?'],
  ['intermediate', 'A change saves time for you but seems to create extra work for another team. How would you evaluate it?'],
  ['advanced', 'A limited fix can help today, but it may hide the larger problem. How would you decide what to report and what to change?'],
  ['advanced', 'The person responsible for a decision is absent when a significant risk emerges. How would you respond within your authority?'],
  ['advanced', 'Several valid suggestions compete for a fixed budget. How would you make the reasoning behind the trade-offs visible?'],
  ['advanced', 'A new team process meets its target, but the people using it report extra work. How would you investigate?'],
  ['advanced', 'A key assumption in your plan becomes uncertain just before approval. How would you communicate the impact?'],
]

const curated: Record<string, RolePrompt[]> = {
  'software-developer': [
    ['technical', 'Data Structures', 'beginner', 'When would a set be a better fit than an array for tracking distinct values?', ['Uniqueness', 'Membership testing', 'Ordering requirements']],
    ['technical', 'Programming Fundamentals', 'beginner', 'How would you separate input validation from the part of a program that transforms valid input?'],
    ['technical', 'Version Control', 'beginner', 'How would you make a Git commit easy for another developer to understand and review?'],
    ['technical', 'Debugging', 'intermediate', 'A feature works for a small data set but becomes slow with realistic input. How would you narrow down the cause?'],
    ['technical', 'Software Engineering', 'intermediate', 'How would you change an existing function without breaking other code that calls it?'],
    ['technical', 'Database Knowledge', 'intermediate', 'What would you check before adding an index to improve a frequently used database query?'],
    ['technical', 'Software Engineering', 'advanced', 'A partial failure can leave two services with different records. How would you reason about recovery and duplicate processing?'],
    ['technical', 'Technical Communication', 'advanced', 'How would you explain a reliability trade-off to a teammate who needs to decide whether to release today?'],
    ['situational', 'Debugging', 'beginner', 'A bug report says an input sometimes disappears. Which details would help you reproduce the behavior?'],
    ['situational', 'Version Control', 'intermediate', 'Two branches changed the same validation rules for different reasons. How would you reconcile the changes and verify the resulting behavior?'],
    ['situational', 'Software Engineering', 'advanced', 'A production regression affects only a subset of users after a release. How would you decide whether to revert or make a targeted fix?'],
  ],
  'qa-engineer': [
    ['technical', 'Test Design', 'beginner', 'A form accepts an integer between 1 and 20. How would you choose a small set of meaningful test inputs?'],
    ['technical', 'Defect Reporting', 'beginner', 'What evidence would help a teammate reproduce a cart total that changes after a refresh?'],
    ['technical', 'Regression Testing', 'beginner', 'How would you choose which existing checkout behaviors to retest after a change to how discounts appear?'],
    ['technical', 'Risk-Based Testing', 'intermediate', 'How would you distinguish a defect that causes the most harm from one that needs to be fixed first?'],
    ['technical', 'Test Automation', 'intermediate', 'Which checks would you automate first for a stable sign-in form, and how would you keep the test data independent?'],
    ['technical', 'Test Design', 'intermediate', 'How would you test sorting when several records have the same primary sort value?'],
    ['technical', 'Test Automation', 'advanced', 'How would you investigate a flaky automated test that fails only when several tests run together?'],
    ['technical', 'Quality Communication', 'advanced', 'How would you summarize remaining release risk when your most important scenarios passed but parts of the test environment were unavailable?'],
    ['situational', 'Defect Reporting', 'beginner', 'A teammate cannot reproduce an issue you reported. What details would you add?'],
    ['situational', 'Risk-Based Testing', 'intermediate', 'Requirements change late and only an hour is available for testing. How would you choose the scenarios to cover first?'],
    ['situational', 'Quality Communication', 'advanced', 'An intermittent reconciliation defect appears just before release. How would you present the evidence and remaining uncertainty to the release owner?'],
  ],
  'medical-technologist': [
    ['technical', 'Laboratory Quality Control', 'beginner', 'What is the difference between a quality control record and a patient result record?', ['Control evidence', 'Reporting purpose', 'Traceable documentation']],
    ['technical', 'Specimen Handling', 'beginner', 'Why is it important to check specimen identification against the related request before accepting the work?'],
    ['technical', 'Laboratory Documentation', 'beginner', 'What information makes a laboratory handoff note useful to the incoming shift?'],
    ['technical', 'Hematology Knowledge', 'beginner', 'What kinds of information does a complete blood count report summarize for the healthcare team?'],
    ['technical', 'Clinical Chemistry Knowledge', 'intermediate', 'How would you explain the purpose of a reference interval without implying that every value inside it is normal for every patient?'],
    ['technical', 'Patient Confidentiality', 'intermediate', 'What information can be included in a practice case discussion while protecting patient identity?'],
    ['technical', 'Laboratory Quality Control', 'intermediate', 'How would you recognize from a quality-control record that a recurring change needs review even if individual entries seem acceptable?'],
    ['technical', 'Laboratory Safety', 'intermediate', 'What should a laboratory orientation verify about how staff identify, report, and escalate safety issues?'],
    ['technical', 'Professional Ethics', 'advanced', 'How would you communicate a reporting delay when the clinical team needs an update but the cause is under review?'],
    ['technical', 'Laboratory Documentation', 'advanced', 'An audit finds a discrepancy between two logs. What records would you check to reconstruct the handoff while preserving the original entries?'],
    ['situational', 'Specimen Handling', 'beginner', 'A specimen label disagrees with the request. How would you pause the work and seek guidance under your laboratory policy?'],
    ['situational', 'Laboratory Quality Control', 'intermediate', 'A control result is flagged while the team is under pressure to release results. How would you document and escalate the issue?'],
    ['situational', 'Patient Confidentiality', 'intermediate', 'A colleague wants to use a screenshot of a patient result in a training session. How would you respond?'],
    ['situational', 'Professional Ethics', 'advanced', 'You discover a possible reporting error after a handoff. How would you establish what happened and involve the appropriate people?'],
    ['situational', 'Laboratory Safety', 'advanced', 'Several staff members report a similar near miss across different shifts. How would you help the supervisor assess the recurring risk?'],
  ],
  'registered-nurse': [
    ['technical', 'Patient Communication', 'beginner', 'How can a teach-back conversation help you check whether a patient understands the information you shared?'],
    ['technical', 'Clinical Documentation', 'beginner', 'What makes a nursing note factual and useful during handover?'],
    ['technical', 'Patient Safety', 'beginner', 'Why is it important to follow the facility policy for patient identification before care?'],
    ['technical', 'Infection Prevention', 'intermediate', 'How does consistent communication about room precautions help a care team during handover?'],
    ['technical', 'Medication Safety', 'intermediate', 'What information would you clarify with the responsible team when an order appears incomplete or unclear?'],
    ['technical', 'Team Communication', 'advanced', 'How would you structure a clear escalation when several team members have observed different aspects of a safety concern?'],
    ['situational', 'Patient Communication', 'beginner', 'A patient seems unsure how to ask questions about their care. How would you make the conversation easier?'],
    ['situational', 'Professional Ethics', 'beginner', 'Someone you do not recognize asks for a patient update. How would you protect confidentiality and direct the request appropriately?'],
    ['situational', 'Patient Safety', 'intermediate', 'Two patients ask for help at once and one describes a new concern. How would you communicate priorities and seek assistance?'],
    ['situational', 'Infection Prevention', 'intermediate', 'A visitor is unfamiliar with posted precautions. How would you address the situation respectfully and check local guidance?'],
    ['situational', 'Clinical Documentation', 'intermediate', 'You notice an entry in your handover notes is incomplete after the next shift starts. How would you correct the record and inform the team?'],
    ['situational', 'Medication Safety', 'advanced', 'Several handoffs contain conflicting medication information. How would you secure clarification and record the outcome without guessing?'],
    ['situational', 'Team Communication', 'advanced', 'A safety concern has been raised twice without an update. How would you use the escalation process and communicate the current uncertainty?'],
  ],
  'accountant': [
    ['technical', 'Accounting Fundamentals', 'beginner', 'How does buying office supplies on credit affect the basic accounting equation?'],
    ['technical', 'Financial Reporting', 'beginner', 'How would you distinguish cash movement from recognized income when explaining a simple transaction?'],
    ['technical', 'Reconciliation', 'beginner', 'Why might a bank statement and a ledger show different balances even when both records are accurate?'],
    ['technical', 'Internal Controls', 'intermediate', 'How does separating approval from payment reduce the risk of errors?'],
    ['technical', 'Financial Documentation', 'intermediate', 'What evidence would you retain so another accountant can follow a posted adjustment?'],
    ['technical', 'Reconciliation', 'intermediate', 'Month-end totals disagree across two systems. How would you separate timing issues from input errors?'],
    ['technical', 'Financial Reporting', 'advanced', 'What evidence would help you assess whether a large year-end variance calls for a correction or an explanation?'],
    ['technical', 'Professional Ethics', 'advanced', 'How would you safeguard the reporting process if you are asked to record an unsupported adjustment before close?'],
    ['situational', 'Internal Controls', 'beginner', 'Two invoices appear to cover the same work. How would you verify the records before processing a payment?'],
    ['situational', 'Financial Documentation', 'intermediate', 'A receipt is missing for a transaction included in a close worksheet. How would you document the exception and seek confirmation?'],
    ['situational', 'Professional Ethics', 'advanced', 'A discrepancy is small in total but has appeared in several periods. How would you decide what to investigate and communicate?'],
  ],
  'civil-engineer': [
    ['technical', 'Structural Engineering', 'beginner', 'How would you explain a load path to a teammate who is new to structural drawings?'],
    ['technical', 'Technical Documentation', 'beginner', 'What details should a drawing revision record so site staff can verify that they have the current information?'],
    ['technical', 'Construction Quality', 'beginner', 'Why should inspection criteria be clear before work begins?'],
    ['technical', 'Design Review', 'intermediate', 'A drawing and the written specification describe different assumptions. What would you check before treating either as current?'],
    ['technical', 'Construction Quality', 'intermediate', 'How would you distinguish an isolated workmanship issue from a process issue across repeated inspections?'],
    ['technical', 'Structural Engineering', 'advanced', 'What assumptions would you document when handing off a preliminary structural assessment for independent review?'],
    ['technical', 'Project Coordination', 'advanced', 'How would you make the consequences of a revised construction sequence visible to design and site teams?'],
    ['situational', 'Site Safety', 'beginner', 'You notice that the site conditions do not match the briefing. How would you report the difference and confirm the safe next step?'],
    ['situational', 'Technical Documentation', 'intermediate', 'Two subcontractors are using different revisions for the same work. How would you establish the current revision and manage the handoff?'],
    ['situational', 'Design Review', 'advanced', 'An unplanned change affects the assumptions behind an approved design. How would you establish what needs review and communicate the impact on work already scheduled?'],
  ],
}

const fieldPrompts: Record<string, [competency: string, ...prompt: Prompt][]> = {
  'information-technology-and-computer-science': [
    ['Technical Communication', 'beginner', 'A teammate reports that a work tool stopped responding. How would you collect enough information to route the problem?'],
    ['Change Control', 'beginner', 'You need to modify a shared application setting. How would you make the change reviewable and reversible?'],
    ['Documentation', 'intermediate', 'A process works on one machine but fails on another. What details would you document to narrow down the difference?'],
    ['Release Readiness', 'intermediate', 'A system works in testing but depends on a feature absent from production. How would you communicate the release risk?'],
    ['Data Privacy', 'advanced', 'A team wants examples from production to diagnose a problem. How would you help them get useful evidence without exposing private records?'],
    ['Incident Communication', 'advanced', 'A dashboard suggests a service recovered, but staff still report interruptions. How would you direct the investigation and update stakeholders?'],
  ],
  'healthcare-and-medical-sciences': [
    ['Patient Confidentiality', 'beginner', 'A shared work area has an unattended record visible to visitors. How would you respond?'],
    ['Team Communication', 'beginner', 'A handover document is missing the contact for a pending issue. How would you locate the responsible person?'],
    ['Documentation', 'intermediate', 'You receive conflicting times for the same event in two records. How would you preserve both entries while seeking clarification?'],
    ['Patient Communication', 'intermediate', 'A person needs information outside your role. How would you provide a helpful handoff?'],
    ['Quality Improvement', 'advanced', 'Several shifts report similar documentation omissions. How would you gather enough information for a supervisor to review the pattern?'],
    ['Patient Safety', 'advanced', 'A workflow update speeds up handoffs but creates confusion over who owns open actions. How would you raise and examine the risk?'],
  ],
  engineering: [
    ['Technical Documentation', 'beginner', 'How would you record a measurement so a colleague could understand how and when it was taken?'],
    ['Safety Awareness', 'beginner', 'A piece of equipment is marked out of service but still appears on the work plan. How would you clarify the plan?'],
    ['Quality Assurance', 'intermediate', 'An item passes one inspection and fails the next. How would you document the difference and plan a review?'],
    ['Design Review', 'intermediate', 'Two teams interpret a performance requirement differently. How would you establish a shared definition before work proceeds?'],
    ['Engineering Judgment', 'advanced', 'An acceptable short-term workaround may affect future maintenance. What evidence would you include in the review?'],
    ['Project Coordination', 'advanced', 'A component substitution would solve a scheduling issue but introduces a new design assumption. How would you route the decision?'],
  ],
  'accounting-and-finance': [
    ['Records Review', 'beginner', 'A transaction reference is inconsistent between two documents. What would you verify before filing them together?'],
    ['Confidentiality', 'beginner', 'A spreadsheet with sensitive amounts is addressed to the wrong distribution list. What would you do?'],
    ['Internal Controls', 'intermediate', 'A system cannot match several payments to records automatically. How would you make sure exceptions are resolved consistently?'],
    ['Financial Communication', 'intermediate', 'An internal report uses a metric that changed definition this month. How would you keep the comparison understandable?'],
    ['Evidence Review', 'advanced', 'A recurring difference is individually small but growing across periods. How would you decide how much evidence to gather?'],
    ['Professional Ethics', 'advanced', 'A review deadline approaches before the supporting records are complete. How would you report what can and cannot be confirmed?'],
  ],
  'business-and-management': [
    ['Process Improvement', 'beginner', 'A regular task takes longer because everyone follows a different order. How would you find a useful starting point for improvement?'],
    ['Business Communication', 'beginner', 'A requested update is too detailed for the time available. How would you decide what to share first?'],
    ['Operational Reporting', 'intermediate', 'What would you do if a progress measure improved but the backlog kept getting longer?'],
    ['Stakeholder Communication', 'intermediate', 'Two departments disagree over who owns a request. How would you help settle responsibility for the current issue?'],
    ['Resource Planning', 'advanced', 'A staffing change helps one process but delays another. What evidence would you bring to a planning meeting?'],
    ['Decision-Making', 'advanced', 'A pilot works well in one team, and leadership wants an immediate rollout. How would you evaluate whether it will transfer?'],
  ],
  'sales-and-marketing': [
    ['Customer Discovery', 'beginner', 'A prospective customer explains a problem without naming a desired solution. How would you prepare a follow-up conversation?'],
    ['Brand Communication', 'beginner', 'How would you check whether a short promotional draft matches an established brand voice?'],
    ['Campaign Measurement', 'intermediate', 'A campaign receives more clicks but fewer qualified inquiries. What would you look into before calling the campaign successful?'],
    ['Creative Briefing', 'intermediate', 'A team interprets the target audience in two different ways. What questions would you use to align the brief?'],
    ['Ethical Communication', 'advanced', 'A requested message makes a claim you cannot substantiate. How would you help the team meet the goal responsibly?'],
    ['Audience Research', 'advanced', 'Responses to a campaign differ sharply across channels. How would you decide whether the message or audience mix is driving the difference?'],
  ],
  education: [
    ['Learner Feedback', 'beginner', 'A learner gets an answer right but cannot explain their reasoning. What would you ask next?'],
    ['Lesson Planning', 'beginner', 'How would you tell whether one learning objective is narrow enough for a short lesson?'],
    ['Formative Assessment', 'intermediate', 'Half a group needs more practice and the rest is ready to move on. How would you plan the next activity?'],
    ['Inclusive Teaching', 'intermediate', 'A learner cannot use the format of an assigned resource. How would you find a suitable way for them to participate?'],
    ['Assessment Design', 'advanced', 'Grades improve after a rubric change, but independent work looks similar. What evidence would help you interpret the change?'],
    ['Family Communication', 'advanced', 'A caregiver challenges an assessment result. How would you review the evidence and keep the discussion constructive?'],
  ],
  'hospitality-and-tourism': [
    ['Guest Communication', 'beginner', 'A guest arrives early and their booking cannot be fulfilled yet. How would you explain what is available?'],
    ['Shift Handover', 'beginner', 'A guest request remains open at the end of your shift. What should the next team know?'],
    ['Service Recovery', 'intermediate', 'A guest received different promises from two staff members. How would you correct the confusion?'],
    ['Guest Privacy', 'intermediate', 'Someone asks if a person is staying at the property. How would you handle the request according to privacy procedures?'],
    ['Operations Planning', 'advanced', 'Delays repeatedly occur when a large group arrives. How would you review the flow and decide which change to try?'],
    ['Guest Safety', 'advanced', 'Conditions change in the middle of a planned group activity. How would you communicate an adjustment and account for accessibility needs?'],
  ],
  'architecture-and-design': [
    ['Client Communication', 'beginner', 'A client says a concept feels too formal. How would you turn that feedback into a useful design discussion?'],
    ['Revision Control', 'beginner', 'Another person needs editable and final copies of a design. How would you make their intended uses clear?'],
    ['Accessible Design', 'intermediate', 'A design concept relies on color to communicate important changes. How would you review its accessibility?'],
    ['Design Documentation', 'intermediate', 'The implementation team finds two different measurements for the same feature. How would you handle the discrepancy?'],
    ['Design Review', 'advanced', 'A late request improves one use case but conflicts with a constraint in the brief. How would you compare the trade-offs?'],
    ['Production Handoff', 'advanced', 'A supplier offers a cheaper alternative with different visual or performance characteristics. How would you evaluate it with the team?'],
  ],
  'arts-and-multimedia': [
    ['Creative Briefing', 'beginner', 'A brief asks for something energetic without more detail. What would you ask to define a clear direction?'],
    ['Asset Organization', 'beginner', 'Multiple people will edit the same project. How would you organize shared assets to avoid confusion?'],
    ['Accessibility', 'intermediate', 'How would you check that an important story detail is understandable when the audience cannot rely on sound?'],
    ['Rights Awareness', 'intermediate', 'A teammate wants to use an image found online. What would you verify before including it in a deliverable?'],
    ['Feedback Iteration', 'advanced', 'Two reviewers agree that a scene is unclear but suggest opposite changes. How would you evaluate the options?'],
    ['Delivery Specifications', 'advanced', 'The final work needs multiple output formats with different limitations. How would you protect the important creative choices during export?'],
  ],
  'psychology-and-social-sciences': [
    ['Confidentiality', 'beginner', 'A discussion includes an identifiable client detail that is unnecessary. How would you handle it professionally?'],
    ['Documentation', 'beginner', 'How would you write an observation so readers can distinguish what happened from your interpretation?'],
    ['Referral Coordination', 'intermediate', 'Someone needs assistance beyond your assigned role. What would help you make a responsible handoff?'],
    ['Research Ethics', 'intermediate', 'A participant appears unsure what their involvement includes. How would you address the uncertainty before continuing?'],
    ['Data Quality', 'advanced', 'A summary suggests improved outcomes, but many participants did not finish follow-up. How would you explain the limitation?'],
    ['Inclusive Facilitation', 'advanced', 'People affected by a service change are missing from a consultation. How would you identify who to involve and which barriers to address?'],
  ],
  'agriculture-and-environmental-sciences': [
    ['Field Documentation', 'beginner', 'What would you record about a field observation so another person can find and interpret it later?'],
    ['Equipment Safety', 'beginner', 'Field equipment is behaving unexpectedly before a routine check. How would you raise the issue?'],
    ['Environmental Monitoring', 'intermediate', 'A monitoring value differs from previous records. How would you establish whether the change merits a closer look?'],
    ['Resource Planning', 'intermediate', 'Work conditions change and the team cannot visit every planned location. How would you choose what to prioritize?'],
    ['Data Quality', 'advanced', 'Two sites appear to change in opposite directions after a process update. What would you check before attributing the difference to the update?'],
    ['Risk Reporting', 'advanced', 'Different teams use different fields to document the same kind of observation. How would you propose improvements without losing existing records?'],
  ],
  'law-and-legal-services': [
    ['Document Organization', 'beginner', 'How would you distinguish drafts from final documents in a shared matter folder?'],
    ['Client Confidentiality', 'beginner', 'A request for a case file comes from someone you have not verified. How would you handle it?'],
    ['Source Verification', 'intermediate', 'Two references disagree about whether an authority is current. What would you verify before citing either one?'],
    ['Deadline Tracking', 'intermediate', 'Two calendars show different dates for the same filing. How would you clarify the date and communicate the uncertainty?'],
    ['Legal Research', 'advanced', 'The strongest source applies in a different jurisdiction. How would you present its potential relevance and limits to a supervisor?'],
    ['Professional Ethics', 'advanced', 'A draft appears to omit a fact that could change the analysis. How would you surface the issue and document the correction?'],
  ],
  'customer-service-and-bpo': [
    ['Active Listening', 'beginner', 'A customer gives several details quickly. How would you confirm which issue they want resolved first?'],
    ['Service Documentation', 'beginner', 'What would you write in a ticket so the next agent can help without asking for every detail again?'],
    ['Customer Privacy', 'intermediate', 'A caller asks you to bypass account checks because they are in a hurry. How would you keep the conversation helpful and protect the account?'],
    ['Escalation', 'intermediate', 'A customer has contacted several agents without resolution. What would you include in the next escalation?'],
    ['Service Quality', 'advanced', 'Call times are shorter but more customers contact support again the next day. How would you investigate the trade-off?'],
    ['Knowledge Base Use', 'advanced', 'Different help articles give conflicting directions for the same issue. How would you handle the current contact and improve the guidance?'],
  ],
  'logistics-and-supply-chain': [
    ['Shipment Tracking', 'beginner', 'Two systems display different delivery statuses. How would you verify what happened before updating the recipient?'],
    ['Inventory Accuracy', 'beginner', 'A received quantity differs from the dispatch record. What information would you capture at the handoff?'],
    ['Supplier Communication', 'intermediate', 'A supplier warns that part of an order may be late. What would you clarify before changing the plan?'],
    ['Warehouse Safety', 'intermediate', 'A faster staging arrangement interferes with a designated walkway. How would you communicate the trade-off and get it reviewed?'],
    ['Supply Planning', 'advanced', 'Improved availability comes with more stock that rarely moves. How would you decide what to investigate?'],
    ['Exception Analysis', 'advanced', 'A service problem only appears on certain routes and shifts. How would you distinguish coordination issues from unreliable data?'],
  ],
  'public-administration': [
    ['Public Communication', 'beginner', 'A resident visits the wrong office for a request. How would you get them to the appropriate service?'],
    ['Records Management', 'beginner', 'What details would you record when handing off an unresolved public service request?'],
    ['Service Accessibility', 'intermediate', 'Several residents struggle to understand instructions on a form. How would you collect evidence and suggest a change?'],
    ['Confidentiality', 'intermediate', 'A person asks for information that may include private records. How would you clarify what can be shared and who should decide?'],
    ['Public Accountability', 'advanced', 'A new workflow improves average processing time but leaves some requests waiting longer. How would you evaluate who is affected?'],
    ['Evidence Assessment', 'advanced', 'Participation in a consultation was concentrated in one group. How would you explain what the responses can support and what is still uncertain?'],
  ],
}

const genericQuestions = [
  ...general.map((prompt) => entry('general', prompt)),
  ...hr.map((prompt) => entry('hr', prompt)),
  ...behavioral.map((prompt) => entry('behavioral', prompt)),
  ...situational.map((prompt) => entry('situational', prompt)),
]

const fieldQuestions = careerFields.flatMap((field) =>
  (fieldPrompts[field.slug] ?? []).map(([competency, ...prompt]) => entry('situational', prompt, field.id, null, competency)),
)

const roleQuestions = jobPositions.flatMap((position) => {
  const curatedPrompts = (curated[position.slug] ?? []).map(
    ([category, competency, ...prompt]) => entry(category, prompt, position.careerFieldId, position.id, competency),
  )
  const appliedPrompts = position.relevantCompetencies.flatMap((competency) => {
    const skill = competency.toLowerCase()
    const title = position.name
    const technicalPrompts: Prompt[] = [
      ['beginner', 'When working as ' + title + ', what would you consider when reviewing your work for ' + skill + '? Describe one useful check.'],
      ['intermediate', 'Two colleagues propose different approaches to ' + skill + '. In the role of ' + title + ', how would you decide which approach fits the work?'],
      ['advanced', 'How would you determine whether a change to ' + skill + ' has improved your work as ' + title + ' when the available evidence is incomplete?'],
    ]
    const situationalPrompt: Prompt = ['intermediate', 'You are working as ' + title + ' when a task involving ' + skill
      + ' is handed over without enough detail. How would you identify what needs verification before continuing?']
    return [
      ...technicalPrompts.map((prompt) => entry('technical', prompt, position.careerFieldId, position.id, competency)),
      entry('situational', situationalPrompt, position.careerFieldId, position.id, competency),
    ]
  })
  return [...curatedPrompts, ...appliedPrompts]
})

export const questionBank: BankQuestion[] = [...genericQuestions, ...fieldQuestions, ...roleQuestions]

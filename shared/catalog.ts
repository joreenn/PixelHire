import type { CareerField, JobPosition } from './contracts.ts'

type PositionSeed = [name: string, competencies: string, specializations?: string]
type CareerSeed = [name: string, icon: string, description: string, positions: PositionSeed[]]

const careers: CareerSeed[] = [
  ['Information Technology and Computer Science', 'code', 'Develop, test, secure, and support software and digital systems.', [
    ['Software Developer', 'Programming Fundamentals|Data Structures|Debugging|Software Engineering|Database Knowledge|Version Control|Technical Communication', 'Full-Stack Development|Application Development|Platform Engineering'],
    ['Frontend Developer', 'Accessible Interfaces|UI State Management|Browser Debugging|Web Performance|Responsive Layout', 'Design Systems|Accessibility|Frontend Performance'],
    ['Backend Developer', 'API Design|Database Transactions|Application Observability|Service Reliability|Authorization', 'API Development|Data Platforms|Distributed Systems'],
    ['Full-Stack Developer', 'API Integration|Data Modeling|Accessible Interfaces|Integration Testing|Version Control', 'Product Engineering|Full-Stack Development|Web Applications'],
    ['Mobile Application Developer', 'Mobile App Lifecycle|Offline Synchronization|Interface Accessibility|Mobile Testing|Battery Performance'],
    ['Web Developer', 'Semantic HTML|Responsive Layout|Browser Compatibility|Web Performance|Accessible Interfaces'],
    ['QA Engineer', 'Test Design|Defect Reporting|Risk-Based Testing|Regression Testing|Test Automation|Quality Communication', 'Manual Testing|Test Automation|Quality Engineering'],
    ['Software Tester', 'Test Case Design|Exploratory Testing|Defect Reporting|Regression Testing|Acceptance Criteria'],
    ['Cybersecurity Analyst', 'Defensive Monitoring|Security Incident Triage|Access Control|Risk Reporting|Security Awareness', 'Security Operations|Governance and Risk|Identity Security'],
    ['Network Administrator', 'Network Reliability|Configuration Management|Connectivity Troubleshooting|Change Control|Network Documentation'],
    ['Database Administrator', 'Database Backups|Query Performance|Access Control|Schema Changes|Disaster Recovery'],
    ['Data Analyst', 'Data Quality|Exploratory Analysis|Metric Definition|Dashboard Design|Statistical Communication'],
    ['Data Scientist', 'Experimental Design|Model Evaluation|Data Preparation|Applied Statistics|Model Limitations'],
    ['Machine Learning Engineer', 'Model Deployment|Data Drift|Training Pipelines|Model Monitoring|Reproducibility'],
    ['AI Engineer', 'Model Evaluation|AI Product Safety|Response Validation|Data Privacy|AI Observability'],
    ['IT Support Specialist', 'Ticket Triage|User Communication|System Diagnostics|Access Support|Knowledge Base Writing'],
    ['Cloud Engineer', 'Infrastructure as Code|Service Availability|Cloud Access Control|Cloud Costs|Release Rollback'],
    ['UI/UX Designer', 'User Research|Interaction Design|Accessibility|Usability Testing|Design Handoff'],
    ['Computer Science Intern', 'Programming Fundamentals|Version Control|Debugging|Technical Communication|Data Structures'],
  ]],
  ['Healthcare and Medical Sciences', 'heart-pulse', 'Practice safety, quality, communication, and professional judgment in healthcare settings.', [
    ['Medical Technologist', 'Laboratory Quality Control|Specimen Handling|Hematology Knowledge|Clinical Chemistry Knowledge|Laboratory Safety|Laboratory Documentation|Professional Ethics|Patient Confidentiality', 'Clinical Laboratory|Hematology|Clinical Chemistry|Laboratory Quality Assurance'],
    ['Registered Nurse', 'Patient Safety|Infection Prevention|Clinical Documentation|Patient Communication|Medication Safety|Team Communication|Professional Ethics', 'Patient Care|Community Health|Medical-Surgical Nursing'],
    ['Pharmacist', 'Medication Safety|Patient Counseling|Inventory Management|Prescription Review|Professional Ethics'],
    ['Physical Therapist', 'Patient Communication|Functional Assessment|Rehabilitation Goals|Outcome Documentation|Interprofessional Collaboration'],
    ['Occupational Therapist', 'Activity Analysis|Patient-Centered Goals|Accessibility|Therapy Documentation|Interprofessional Collaboration'],
    ['Radiologic Technologist', 'Patient Identification|Imaging Quality|Radiation Safety Awareness|Equipment Checks|Patient Communication'],
    ['Medical Assistant', 'Patient Intake|Scheduling Procedures|Infection Prevention|Clinical Documentation|Patient Confidentiality'],
    ['Clinical Laboratory Assistant', 'Specimen Handling|Laboratory Documentation|Quality Escalation|Laboratory Safety|Patient Confidentiality'],
    ['Respiratory Therapist', 'Patient Communication|Equipment Safety Awareness|Clinical Documentation|Team Communication|Patient Safety'],
    ['Nutritionist or Dietitian', 'Nutrition Assessment Principles|Patient Counseling|Inclusive Communication|Evidence Appraisal|Documentation'],
    ['Healthcare Administrator', 'Healthcare Operations|Scheduling|Patient Confidentiality|Service Quality|Workflow Improvement'],
    ['Medical Technology Intern', 'Laboratory Quality Control|Specimen Handling|Laboratory Documentation|Laboratory Safety|Professional Ethics'],
  ]],
  ['Engineering', 'wrench', 'Develop safe designs, document decisions, and solve workplace engineering problems.', [
    ['Civil Engineer', 'Structural Engineering|Construction Quality|Technical Documentation|Site Safety|Design Review|Project Coordination', 'Structural Engineering|Construction Management|Transportation Engineering'],
    ['Mechanical Engineer', 'Mechanical Design|Tolerance Analysis|Root-Cause Analysis|Equipment Reliability|Engineering Safety'],
    ['Electrical Engineer', 'Electrical Design Review|Load Planning|Electrical Safety|Technical Documentation|Quality Assurance'],
    ['Electronics Engineer', 'Circuit Review|Test Planning|Measurement Interpretation|Component Selection|Technical Documentation'],
    ['Industrial Engineer', 'Process Improvement|Capacity Planning|Work Measurement|Quality Assurance|Workflow Design'],
    ['Chemical Engineer', 'Process Safety Awareness|Process Documentation|Quality Monitoring|Material Balance Concepts|Change Review'],
    ['Computer Engineer', 'System Integration|Embedded Testing|Requirements Traceability|Hardware Diagnostics|Reliability'],
    ['Environmental Engineer', 'Environmental Monitoring|Data Quality|Environmental Risk|Project Documentation|Stakeholder Communication'],
    ['Engineering Intern', 'Technical Documentation|Design Review|Engineering Safety|Measurement Quality|Team Communication'],
  ]],
  ['Accounting and Finance', 'calculator', 'Work with records, controls, reporting, and financial decisions.', [
    ['Accountant', 'Accounting Fundamentals|Financial Reporting|Internal Controls|Reconciliation|Professional Ethics|Financial Documentation', 'Assurance|Financial Reporting|Management Accounting'],
    ['Auditor', 'Audit Evidence|Audit Sampling|Internal Controls|Audit Documentation|Professional Ethics'],
    ['Bookkeeper', 'Journal Entries|Reconciliation|Transaction Records|Bookkeeping Controls|Month-End Closing'],
    ['Financial Analyst', 'Financial Modeling|Variance Analysis|Forecasting|Scenario Analysis|Financial Communication'],
    ['Tax Associate', 'Records Review|Research Skills|Tax Documentation|Client Confidentiality|Deadline Management'],
    ['Payroll Specialist', 'Payroll Reconciliation|Confidentiality|Exception Handling|Payroll Documentation|Deadline Management'],
    ['Banking Associate', 'Transaction Documentation|Customer Communication|Identity Verification|Banking Operations|Escalation'],
    ['Accounting Intern', 'Accounting Fundamentals|Reconciliation|Financial Documentation|Internal Controls|Professional Ethics'],
  ]],
  ['Business and Management', 'briefcase-business', 'Coordinate teams, improve operations, and turn business decisions into action.', [
    ['Business Administrator', 'Resource Planning|Process Improvement|Business Communication|Operational Reporting|Decision-Making'],
    ['Business Analyst', 'Requirements Elicitation|Process Modeling|Stakeholder Communication|Acceptance Criteria|Impact Analysis'],
    ['Operations Manager', 'Operational Metrics|Capacity Planning|Process Improvement|People Management|Risk Escalation'],
    ['Project Coordinator', 'Schedule Tracking|Issue Escalation|Project Documentation|Stakeholder Communication|Dependency Management'],
    ['Human Resources Associate', 'Recruitment Coordination|Employee Confidentiality|Policy Communication|Conflict Resolution|Inclusive Practices'],
    ['Administrative Assistant', 'Calendar Management|Records Management|Business Communication|Prioritization|Confidentiality'],
    ['Entrepreneur', 'Customer Discovery|Resource Planning|Business Modeling|Decision-Making|Stakeholder Communication'],
    ['Management Trainee', 'Process Improvement|Business Communication|Data Interpretation|Decision-Making|Team Coordination'],
  ]],
  ['Sales and Marketing', 'megaphone', 'Understand customers, plan campaigns, and explain commercial decisions.', [
    ['Sales Representative', 'Customer Discovery|Objection Handling|Pipeline Management|Ethical Sales|Customer Communication'],
    ['Marketing Specialist', 'Audience Research|Campaign Planning|Brand Communication|Campaign Measurement|Creative Briefing'],
    ['Digital Marketing Specialist', 'Channel Planning|Campaign Measurement|Experiment Design|Audience Segmentation|Attribution'],
    ['Social Media Manager', 'Content Planning|Community Management|Social Analytics|Brand Voice|Escalation'],
    ['Brand Associate', 'Brand Positioning|Campaign Planning|Creative Briefing|Brand Consistency|Consumer Research'],
    ['Market Research Analyst', 'Research Design|Sampling Considerations|Data Quality|Audience Research|Research Communication'],
    ['Account Executive', 'Account Planning|Negotiation|Customer Discovery|Pipeline Management|Stakeholder Communication'],
  ]],
  ['Education', 'graduation-cap', 'Design learning experiences, assess understanding, and support learners.', [
    ['Elementary Teacher', 'Lesson Planning|Classroom Management|Formative Assessment|Inclusive Teaching|Family Communication'],
    ['High School Teacher', 'Subject Instruction|Formative Assessment|Classroom Management|Inclusive Teaching|Lesson Planning'],
    ['College Instructor', 'Course Design|Assessment Design|Academic Feedback|Inclusive Instruction|Academic Integrity'],
    ['Teaching Assistant', 'Learner Support|Grading Consistency|Instructional Communication|Confidentiality|Classroom Support'],
    ['Special Education Teacher', 'Accessible Instruction|Individual Learning Supports|Progress Monitoring|Family Communication|Team Collaboration'],
    ['Tutor', 'Learning Diagnostics|Scaffolded Instruction|Learner Feedback|Session Planning|Progress Monitoring'],
    ['Education Intern', 'Lesson Planning|Classroom Support|Formative Assessment|Professional Ethics|Inclusive Teaching'],
  ]],
  ['Hospitality and Tourism', 'hotel', 'Serve guests, resolve service problems, and coordinate guest-facing operations.', [
    ['Hotel Front Desk Associate', 'Guest Communication|Reservation Management|Complaint Handling|Guest Privacy|Service Recovery'],
    ['Hotel Staff', 'Guest Service|Quality Checks|Safety Escalation|Shift Handover|Team Coordination'],
    ['Restaurant Manager', 'Service Operations|Staff Scheduling|Food Safety Awareness|Complaint Handling|Cost Monitoring'],
    ['Food and Beverage Associate', 'Food Safety Awareness|Guest Communication|Order Accuracy|Service Recovery|Shift Handover'],
    ['Tour Guide', 'Itinerary Planning|Guest Safety|Group Communication|Local Interpretation|Time Management'],
    ['Travel Consultant', 'Itinerary Planning|Customer Discovery|Booking Documentation|Travel Change Handling|Clear Communication'],
    ['Hospitality Intern', 'Guest Communication|Service Standards|Shift Handover|Complaint Handling|Team Coordination'],
  ]],
  ['Architecture and Design', 'drafting-compass', 'Interpret design briefs, communicate design choices, and manage reviews.', [
    ['Architect', 'Design Briefing|Spatial Planning|Design Documentation|Design Review|Client Communication'],
    ['Interior Designer', 'Space Planning|Material Selection|Accessible Design|Client Communication|Design Documentation'],
    ['Draftsperson', 'Drawing Conventions|Revision Control|Technical Coordination|Drawing Accuracy|Design Documentation'],
    ['Architectural Assistant', 'Drawing Coordination|Design Research|Presentation Development|Revision Control|Technical Documentation'],
    ['Graphic Designer', 'Visual Hierarchy|Brand Consistency|Typography|Production Handoff|Accessibility'],
    ['Product Designer', 'User Research|Prototyping|Design Systems|Interaction Design|Design Communication'],
  ]],
  ['Arts and Multimedia', 'palette', 'Tell stories through images, motion, audio, and digital media.', [
    ['Multimedia Artist', 'Visual Storytelling|Media Production|Creative Briefing|Asset Organization|Client Feedback'],
    ['Animator', 'Animation Timing|Storyboarding|Character Consistency|Asset Organization|Feedback Iteration'],
    ['Video Editor', 'Editorial Pacing|File Organization|Audio Editing|Accessibility Captions|Delivery Specifications'],
    ['Photographer', 'Composition|Lighting Fundamentals|Image Selection|Rights Awareness|Client Communication'],
    ['Content Creator', 'Content Planning|Audience Research|Editorial Judgment|Rights Awareness|Content Measurement'],
    ['Motion Graphics Designer', 'Motion Typography|Storyboard Communication|Animation Timing|Style Consistency|Asset Handoff'],
  ]],
  ['Psychology and Social Sciences', 'brain', 'Practice research, respectful communication, and the professional handling of sensitive information.', [
    ['Psychology Assistant', 'Participant Communication|Behavioral Documentation|Confidentiality|Referral Awareness|Professional Boundaries'],
    ['Guidance Associate', 'Active Listening|Referral Awareness|Confidentiality|Learner Support|Professional Boundaries'],
    ['Social Worker', 'Client Communication|Case Documentation|Referral Coordination|Professional Boundaries|Confidentiality'],
    ['Research Assistant', 'Research Documentation|Data Quality|Participant Communication|Research Ethics|Reproducibility'],
    ['Community Development Associate', 'Community Consultation|Program Planning|Inclusive Facilitation|Outcome Tracking|Stakeholder Communication'],
    ['Human Services Assistant', 'Service Navigation|Case Documentation|Client Communication|Confidentiality|Referral Coordination'],
  ]],
  ['Agriculture and Environmental Sciences', 'sprout', 'Manage field observations, resources, records, and sustainability decisions.', [
    ['Agriculturist', 'Field Observation|Resource Planning|Crop Records|Soil Stewardship|Stakeholder Communication'],
    ['Agricultural Technician', 'Field Documentation|Equipment Checks|Data Collection Quality|Workplace Safety|Sample Recordkeeping'],
    ['Farm Manager', 'Resource Allocation|Staff Coordination|Farm Records|Supply Planning|Risk Management'],
    ['Environmental Officer', 'Environmental Monitoring|Data Quality|Environmental Documentation|Risk Reporting|Stakeholder Communication'],
    ['Agricultural Research Assistant', 'Research Documentation|Field Data Quality|Sampling Plans|Reproducibility|Data Interpretation'],
  ]],
  ['Law and Legal Services', 'scale', 'Organize legal information, verify sources, and handle confidential documents.', [
    ['Legal Assistant', 'Document Organization|Deadline Tracking|Client Confidentiality|Citation Checking|Matter Coordination'],
    ['Paralegal', 'Legal Research|Document Review|Case Timelines|Client Confidentiality|Source Verification'],
    ['Legal Researcher', 'Source Verification|Legal Research|Citation Checking|Research Synthesis|Jurisdiction Awareness'],
    ['Law Intern', 'Legal Research|Citation Checking|Client Confidentiality|Professional Boundaries|Case Summaries'],
    ['Lawyer', 'Legal Research|Client Communication|Issue Spotting|Professional Ethics|Document Review'],
  ]],
  ['Customer Service and BPO', 'headset', 'Support customers and communicate clear next steps across service channels.', [
    ['Customer Service Representative', 'Active Listening|Complaint Handling|Service Documentation|Customer Privacy|Escalation'],
    ['Technical Support Representative', 'Troubleshooting|Customer Communication|Ticket Documentation|Knowledge Base Use|Escalation'],
    ['Call Center Agent', 'Call Control|Active Listening|Customer Verification|Service Documentation|Escalation'],
    ['Virtual Assistant', 'Scheduling|Task Prioritization|Process Documentation|Client Communication|Confidentiality'],
    ['Chat Support Agent', 'Written Communication|Concurrent Queue Handling|Customer Privacy|Ticket Documentation|Escalation'],
    ['Customer Success Associate', 'Customer Onboarding|Product Adoption|Account Health|Customer Communication|Renewal Coordination'],
  ]],
  ['Logistics and Supply Chain', 'truck', 'Coordinate inventory, suppliers, shipments, and reliable delivery handoffs.', [
    ['Logistics Coordinator', 'Shipment Tracking|Carrier Communication|Exception Handling|Route Coordination|Logistics Documentation'],
    ['Warehouse Associate', 'Receiving Checks|Inventory Accuracy|Warehouse Safety|Order Fulfillment|Shift Handover'],
    ['Inventory Specialist', 'Cycle Counting|Inventory Reconciliation|Stock Reporting|Exception Handling|Inventory Controls'],
    ['Procurement Associate', 'Supplier Evaluation|Purchase Documentation|Cost Comparison|Procurement Ethics|Vendor Communication'],
    ['Supply Chain Analyst', 'Demand Analysis|Inventory Metrics|Supply Planning|Exception Analysis|Data Quality'],
    ['Delivery Operations Coordinator', 'Route Coordination|Delivery Exceptions|Dispatch Communication|Service Metrics|Logistics Documentation'],
  ]],
  ['Public Administration', 'landmark', 'Provide fair public services and maintain clear records and procedures.', [
    ['Administrative Officer', 'Records Management|Workflow Coordination|Public Accountability|Process Documentation|Stakeholder Communication'],
    ['Government Employee', 'Public Service Ethics|Records Management|Service Standards|Confidentiality|Escalation'],
    ['Public Service Associate', 'Public Communication|Service Accessibility|Case Routing|Records Management|Public Service Ethics'],
    ['Policy Research Assistant', 'Policy Research|Evidence Assessment|Data Quality|Research Writing|Stakeholder Communication'],
    ['Public Administration Intern', 'Public Service Ethics|Records Management|Research Writing|Service Operations|Team Communication'],
  ]],
]

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

/** Deterministic UUIDs keep deployed seed references stable across catalog additions and reordering. */
export function seedId(namespace: string, key: string): string {
  const input = namespace + ':' + key
  const hexadecimal = [0, 1, 2, 3].map((sample) => {
    let hash = 2166136261 ^ Math.imul(sample, 1597334677)
    for (const character of input) {
      hash = Math.imul(hash ^ (character.codePointAt(0) ?? 0), 16777619)
    }
    return (hash >>> 0).toString(16).padStart(8, '0')
  }).join('')
  return [hexadecimal.slice(0, 8), hexadecimal.slice(8, 12), '4' + hexadecimal.slice(13, 16),
    '8' + hexadecimal.slice(17, 20), hexadecimal.slice(20)].join('-')
}

export const careerFields: CareerField[] = careers.map(([name, icon, description], index) => {
  const slug = slugify(name)
  return { id: seedId('career', slug), slug, name, description, icon, displayOrder: index + 1 }
})

export const jobPositions: JobPosition[] = careers.flatMap(([fieldName, , , positions]) => {
  const fieldSlug = slugify(fieldName)
  return positions.map(([name, skills, specialties]) => {
    const slug = slugify(name)
    const relevantCompetencies = skills.split('|')
    return {
      id: seedId('position', fieldSlug + '/' + slug),
      careerFieldId: seedId('career', fieldSlug),
      slug,
      name,
      description: 'Practice ' + relevantCompetencies.slice(0, 3).map((value) => value.toLowerCase()).join(', ') + '.',
      relevantCompetencies,
      suggestedSpecializations: specialties?.split('|') ?? [],
    }
  })
})

'use strict';
// Executive profile for the founder page. Content is written from facts the founder supplied; nothing here invents employment history,
// dates, awards, revenue, staff or registration details. Future ambitions are always worded as ambitions.
const catalog = require('../data/techCatalog');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const IDENTITY = ['Founder of ClickDev Inc.', 'Founder of ZOVO Seller', 'Founder & Chief Executive Officer', 'Technology Entrepreneur', 'Full Stack Developer', 'Software Developer', 'Digital Product Creator', 'Technology Innovator', 'Business Idea Developer', 'Independent Technology Builder', 'Product Development Enthusiast', 'Digital Business Strategist'];
const INTERESTS = ['Software Development', 'Full Stack Development', 'Website Development', 'Android Application Development', 'Artificial Intelligence', 'Business Technology', 'Digital Product Development', 'Cloud-Based Platforms', 'Marketplace Development', 'Software Architecture', 'Product Innovation', 'Business Automation', 'Technology Research', 'Digital Entrepreneurship', 'Global Technology Development'];
const BIO = [
  'I am Tanay Sardar, a technology entrepreneur, software developer and independent digital product creator. I am the Founder and Chief Executive Officer of ClickDev Inc. and the builder of ZOVO Seller.',
  'I am drawn to the point where a creative idea turns into something people can actually use: a website, an application, a platform or a business process. That is the work I enjoy most, and it is why I build products end to end, from planning and architecture to deployment and maintenance.',
  'My interests run across software engineering, full stack and Android development, cloud-based platforms, marketplace systems, business automation and artificial intelligence. I like learning new technologies and then putting them to work in real products.',
  'My goal is to grow ClickDev Inc. into an internationally recognised technology company: to create products, build businesses, develop innovative technology and, over time, assemble a professional organisation around them.',
];
const COMPETENCIES = [
  ['Business Ideas', 'Spotting needs that software can meet and shaping them into workable products.', 'Idea generation, opportunity assessment, concept validation', 'Marketplaces, digital services, automation', 'Core interest'],
  ['Project Planning', 'Breaking ambitious ideas into clear phases that can be built, tested and released.', 'Scoping, milestones, release planning', 'Roadmaps, checklists, version notes', 'Core practice'],
  ['Problem Solving', 'Tracing a problem to its root cause and fixing the cause, not only the symptom.', 'Debugging, diagnosis, verification', 'Logs, tests, reproduction steps', 'Core practice'],
  ['Coding & Programming', 'Writing readable, maintainable code across the stack.', 'Application logic, APIs, data access, tooling', 'JavaScript, Node.js, SQL, HTML, CSS', 'Hands-on'],
  ['Website Development', 'Building responsive, fast and search-friendly websites and web applications.', 'Front end, back end, SEO, deployment', 'Corporate sites, portals, dashboards', 'Hands-on'],
  ['App Development', 'Creating mobile and utility applications for everyday use.', 'Android and cross-platform apps, WebView apps', 'Android Studio, Flutter, Firebase', 'Hands-on'],
  ['Team Management', 'Organising people and work so that everyone knows what matters next.', 'Role design, coordination, review', 'Department planning, task tracking', 'Developing discipline'],
  ['Marketing & Branding', 'Presenting a product clearly so the right people understand it and trust it.', 'Positioning, identity, communication', 'Brand kits, landing pages, SEO', 'Active interest'],
  ['AI & Technology', 'Using AI and emerging technology where they make a product genuinely better.', 'Assistants, automation, research', 'Gemini, OpenAI and Claude APIs, RAG', 'Active interest'],
  ['Creative Thinking', 'Looking for a different route before accepting the obvious one.', 'Concept exploration, UX ideas, naming', 'Prototypes, sketches, experiments', 'Core strength'],
  ['Leadership', 'Setting direction, making decisions and taking responsibility for outcomes.', 'Vision, prioritisation, accountability', 'Strategic planning, product direction', 'Growing with the company'],
  ['Creating New Things Independently', 'Taking an idea from a blank page to a working product without waiting for permission.', 'Self-directed research, building, shipping', 'Independent products and experiments', 'Defining trait'],
];
const CAPABILITIES = {
  'Website Development': ['Corporate Websites', 'Business Websites', 'Personal Portfolios', 'E-commerce Websites', 'Web Applications', 'Admin Dashboards', 'Customer Portals', 'Seller Portals', 'Responsive Websites', 'SEO-Friendly Websites'],
  'Application Development': ['Android Applications', 'Utility Applications', 'Business Applications', 'Productivity Applications', 'Financial Applications', 'Customer Applications', 'Custom Software Applications'],
  'Backend Engineering': ['REST APIs', 'Database Architecture', 'Authentication', 'Authorization', 'Business Logic', 'Payment Processing', 'Webhook Systems', 'Notification Systems', 'Background Jobs', 'Server Management'],
  'Product Engineering': ['Product Planning', 'Requirement Analysis', 'System Architecture', 'Feature Development', 'Product Testing', 'Deployment', 'Maintenance', 'Performance Optimization'],
};
const BUSINESS = ['Business Idea Generation', 'Startup Planning', 'Business Strategy', 'Business Model Development', 'Product Strategy', 'Digital Entrepreneurship', 'Online Business Development', 'Marketplace Development', 'E-commerce Business', 'Cloud-Based Business', 'Business Automation', 'Customer Experience', 'Market Research', 'Brand Development', 'Marketing Strategy', 'Revenue Model Planning', 'Business Operations', 'Business Growth', 'Product Management', 'Strategic Planning', 'Technology Entrepreneurship', 'International Business Ambitions'];
const COMPANY = [
  ['Company Overview', 'ClickDev Inc. is the technology company I founded. It is my vehicle for building software products and digital business platforms in the fields of technology, software development and digital innovation.'],
  ['Corporate Vision', 'To become a globally recognised technology company that develops innovative software, intelligent applications and powerful digital ecosystems.'],
  ['Corporate Mission', 'To turn creative ideas into useful technology, solve real-world problems and create opportunities through digital innovation.'],
  ['Products and Services', 'Intended business areas: web development, application development, software engineering, AI-powered solutions, digital business platforms, custom software development, technology consulting, digital product development, business automation and digital transformation.'],
  ['Technology Focus', 'Full stack web platforms, Android and cross-platform applications, cloud-based systems, marketplace and wallet engineering, bots and messaging integrations, and applied AI.'],
  ['Business Strategy', 'Build real products first, learn from real users, and grow the organisation around the products that prove themselves.'],
  ['Organizational Structure', 'Today the company is led by its founder. The structure below is a plan for how the organisation could be arranged as it grows; the roles shown there are possible designations, not confirmed staff.'],
  ['Leadership', 'Tanay Sardar leads as Founder & Chief Executive Officer. Published team members appear on the Team page and nowhere else.'],
  ['Future Roadmap', 'Ambitions: develop multiple digital products, explore advanced AI, build a professional team and move toward international markets. These are goals, not current claims.'],
  ['Company Culture', 'Build boldly, stay curious, keep quality high, protect users and their money, and never stop learning.'],
];
const PROJECTS = [
  { n: 'ZOVO Seller', cat: 'Cloud selling and digital marketplace', st: 'Deployed', url: 'https://google-cloud-seller.onrender.com', d: 'A marketplace where sellers submit authorised cloud-related services and withdraw their earnings by Bank, UPI or Gift Card.', stack: 'Node.js, Express, PostgreSQL, Supabase, Telegraf, Socket.IO, Firebase Authentication', f: ['Seller and listing management', 'Gift card products', 'User, seller and admin dashboards', 'Wallet and transaction management', 'Withdrawal management', 'Telegram integration', 'Background jobs and notifications', 'Provider API integration'] },
  { n: 'FINZO', cat: 'Gift card marketplace and seller ecosystem', st: 'Project (status to be confirmed)', url: '', d: 'A digital gift card marketplace and seller ecosystem project with brand catalog, seller management, wallet, orders and administration.', stack: 'Node.js, PostgreSQL', f: ['Brand catalog', 'Seller management', 'Wallet', 'Orders', 'Administration'] },
  { n: 'TS Wallet', cat: 'Digital wallet and payments', st: 'Conceptual', url: '', d: 'A digital wallet and payment platform concept.', stack: 'To be decided', f: ['Wallet balance', 'Payments', 'Transaction history'] },
  { n: 'Note Pro', cat: 'Productivity application', st: 'Application project', url: '', d: 'A digital note-taking application.', stack: 'HTML, CSS, JavaScript, Android WebView', f: ['Note creation', 'Organisation', 'Offline-friendly design'] },
  { n: 'NaukriIndia', cat: 'Information and alerts platform', st: 'Project (status to be confirmed)', url: '', d: 'A job information and alert platform.', stack: 'To be confirmed', f: ['Job information', 'Alerts'] },
];
const JOURNEY = [
  ['The spark', 'I am inspired by the entrepreneurial journey of Mark Zuckerberg and by the idea that a major technology company can grow from one original concept.'],
  ['Learning by building', 'I learn best by making things. Each project teaches me something that the next one uses.'],
  ['Shipping real products', 'I want my work to be used, so I build complete products: interface, logic, data, security and deployment.'],
  ['Founding ClickDev Inc.', 'I established ClickDev Inc. to give my products and ideas a professional home and a long-term direction.'],
  ['Building the team', 'Next I want to create a professional team that shares the mission and the standards.'],
  ['Reaching further', 'My ambition is to explore AI and future technologies and to establish a global business presence with a strong digital ecosystem.'],
];
const AMBITIONS = ['Develop my own technology products', 'Build an innovative software company', 'Create a professional team', 'Develop multiple successful applications', 'Explore AI and future technologies', 'Establish a global business presence', 'Create a strong digital ecosystem'];
const LEADERSHIP = {
  'Corporate Leadership': ['Corporate Vision', 'Business Direction', 'Strategic Planning', 'Executive Decision Making', 'Organizational Development'],
  'Technology Leadership': ['Technology Strategy', 'Software Architecture Planning', 'Product Engineering Direction', 'Technical Research', 'Innovation Planning'],
  'Product Leadership': ['Product Development', 'Product Prioritization', 'Feature Planning', 'Product Quality', 'Product Improvement'],
  'Business Leadership': ['Business Development', 'Market Research', 'Business Operations Planning', 'Brand Development', 'Growth Strategy'],
  'Organizational Leadership': ['Team Structure', 'Department Planning', 'Team Coordination', 'Project Management', 'Performance Review'],
};
const DEPARTMENTS = ['Executive Management', 'Technology & Engineering', 'Software Development', 'Web Development', 'Mobile Development', 'AI & Research', 'Product Management', 'UI/UX Design', 'Quality Assurance', 'Cybersecurity', 'Cloud Infrastructure', 'DevOps', 'Database Management', 'Business Development', 'Finance & Accounting', 'Human Resources', 'Marketing', 'Branding', 'Sales', 'Customer Support', 'Operations', 'Legal & Compliance', 'Research & Development', 'Strategic Partnerships', 'Project Management'];
const DESIGNATIONS = ['Chief Technology Officer', 'Chief Operating Officer', 'Chief Financial Officer', 'Chief Marketing Officer', 'Chief Product Officer', 'Chief Information Officer', 'Chief Information Security Officer', 'Head of Engineering', 'Head of Research & Development', 'Head of Business Development', 'Finance Manager', 'HR Manager', 'Project Manager', 'Product Manager', 'Software Engineer', 'Full Stack Developer', 'Backend Developer', 'Frontend Developer', 'Android Developer', 'UI/UX Designer', 'DevOps Engineer', 'Database Administrator', 'QA Engineer', 'Security Analyst', 'Marketing Manager', 'Sales Manager', 'Customer Support Manager'];
const MINDSET = [
  ['Creative Thinking', 'I look for original routes to a problem and test them quickly.'], ['Problem Solving', 'I work methodically from symptom to cause to fix to proof.'], ['Independent Thinking', 'I form my own view from evidence before following a trend.'], ['Business Ideas', 'I keep asking which real need a piece of software could serve.'],
  ['Project Planning', 'I prefer a clear plan with checkpoints over improvisation.'], ['Self-Motivation', 'I start and finish work without needing to be pushed.'], ['Innovation', 'I want my products to do something better, not merely something different.'], ['Leadership', 'I take responsibility for direction and for results.'],
  ['Team Management', 'I aim to give people clarity, context and room to do good work.'], ['Strategic Thinking', 'I weigh short-term effort against long-term position.'], ['Learning New Technologies', 'I treat new tools as opportunities to learn and to evaluate honestly.'], ['Building New Things', 'Creating something that did not exist before is what motivates me.'],
  ['Determination', 'I keep going when a problem is harder than expected.'], ['Persistence', 'I return to difficult work until it is solved properly.'], ['Curiosity', 'I ask how things work and why they were built that way.'], ['Future-Oriented Thinking', 'I design today\'s product with tomorrow\'s growth in mind.'],
];
const MARKETING = ['Personal Branding', 'Corporate Branding', 'Brand Identity', 'Digital Marketing', 'Marketing Strategy', 'Product Positioning', 'Brand Communication', 'Customer Engagement', 'Product Presentation', 'Business Promotion', 'Online Growth Strategy', 'Digital Presence', 'Brand Development'];
const GOALS = ['Build an internationally recognized technology brand', 'Develop multiple successful digital products', 'Explore advanced AI technologies', 'Build a professional organization', 'Establish a strong technology ecosystem', 'Expand into international markets', 'Create innovative solutions for businesses and individuals'];
const QUOTES = ['I don\'t just want to use technology. I want to create technology.', 'Every great innovation begins with an idea, and every meaningful achievement begins with the courage to build.', 'Think beyond limitations. Build beyond expectations.', 'Dream Big. Think Different. Build Boldly. Never Stop Innovating.'];
const VISION = 'To establish a globally recognized technology company that develops innovative software, intelligent applications and powerful digital ecosystems.';
const MISSION = 'To transform creative ideas into useful technology, develop innovative products, solve real-world problems and create opportunities through digital innovation.';

/** Count of distinct profile points on the page (used in the page, the download and the tests). */
function points() {
  return IDENTITY.length + INTERESTS.length + BIO.length + COMPETENCIES.length + Object.values(CAPABILITIES).flat().length + BUSINESS.length + COMPANY.length + PROJECTS.length + JOURNEY.length + AMBITIONS.length
    + Object.values(LEADERSHIP).flat().length + MINDSET.length + MARKETING.length + GOALS.length + QUOTES.length + 2;
}

const NAV = [['about', 'About'], ['leadership', 'Leadership'], ['competencies', 'Competencies'], ['technology', 'Technology'], ['capabilities', 'Capabilities'], ['business', 'Business'], ['company', 'Company'], ['projects', 'Projects'], ['journey', 'Journey'], ['structure', 'Structure'], ['vision', 'Vision']];
const chips = (a) => `<ul class="ex25-chips">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;

function render(m, b, stats) {
  const all = catalog.entries();
  const levels = catalog.LEVELS;
  const cats = catalog.CATEGORIES;
  const statItems = [[stats.projects, 'Projects in portfolio'], [stats.deployed, 'Deployed website'], [stats.catalog, 'Technologies in catalog (not a mastery count)'], [stats.team, 'Verified team members']].filter((x) => x[0] > 0);
  return `<div class="ex25" id="ex25" data-total="${all.length}">
<div class="ex25-hero" aria-hidden="false"><div class="ex25-scene" aria-hidden="true"><div class="ex25-cube"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="ex25-ring"><span></span><span></span><span></span><span></span><span></span><span></span></div></div>
<div class="ex25-tilt"><small>Executive profile</small><h2>${esc(m.name)}</h2><p>${esc(m.title)} &middot; ${esc((b && b.name) ? 'ClickDev Inc.' : 'ClickDev Inc.')}</p><p class="ex25-lead">${esc(BIO[0])}</p>
<div class="ex25-cta"><a class="lg-btn" href="https://google-cloud-seller.onrender.com" rel="noopener">Visit ZOVO Seller</a><a class="lg-btn alt" href="#ex-projects">View projects</a><a class="lg-btn alt" href="/contact">Contact</a><a class="lg-btn alt" href="/team/${esc(m.slug)}/biography.txt" download>Download biography</a><button type="button" class="lg-btn alt" data-ex-print>Print profile</button></div></div></div>
<nav class="ex25-nav" aria-label="Profile sections">${NAV.map(([id, l]) => `<a href="#ex-${id}">${l}</a>`).join('')}</nav>
<section id="ex-about" class="ex25-sec"><h2>About</h2>${BIO.map((p) => `<p>${esc(p)}</p>`).join('')}<h3>Professional identity</h3>${chips(IDENTITY)}<h3>Interests</h3>${chips(INTERESTS)}
<p class="ex25-note">This profile describes what I do and what I want to build. It does not claim employment at other companies, awards or figures that are not shown with a source.</p></section>
${statItems.length ? `<section class="ex25-stats" aria-label="Verified statistics">${statItems.map(([n, l]) => `<div class="ex25-card3d"><b data-count="${n}">${n}</b><span>${esc(l)}</span></div>`).join('')}</section>` : ''}
<section id="ex-leadership" class="ex25-sec"><h2>Executive leadership and responsibilities</h2><p>These are the areas I am responsible for as Founder &amp; CEO. The company is at an early stage, so many of these functions are carried by me directly.</p><div class="ex25-grid">${Object.entries(LEADERSHIP).map(([k, v]) => `<article class="ex25-card3d"><h3>${esc(k)}</h3><ul>${v.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></article>`).join('')}</div></section>
<section id="ex-competencies" class="ex25-sec"><h2>Core competencies</h2><p>Tap a card to turn it over for responsibilities and related technologies. No percentages are shown because skill cannot be honestly reduced to a number.</p><div class="ex25-grid">${COMPETENCIES.map(([n, d, r, t, c]) => `<button type="button" class="ex25-flip" aria-label="${esc(n)}: show details"><span class="ex25-face"><b>${esc(n)}</b><span>${esc(d)}</span><em>${esc(c)}</em></span><span class="ex25-face back"><b>Responsibilities</b><span>${esc(r)}</span><b>Related</b><span>${esc(t)}</span></span></button>`).join('')}</div>
<h3>Leadership mindset</h3><div class="ex25-grid sm">${MINDSET.map(([n, d]) => `<div class="ex25-mini"><b>${esc(n)}</b><span>${esc(d)}</span></div>`).join('')}</div></section>
<section id="ex-technology" class="ex25-sec"><h2>Technical expertise catalog</h2><p>${all.length.toLocaleString('en-IN')} technologies in ${cats.length} categories. <strong>The catalog shows the range of technology I work with, follow or plan to learn. It is not a count of technologies I have mastered.</strong> Skill labels appear only where a technology is used in products I have shipped.</p>
<div class="ex25-tools"><input id="ex-q" type="search" placeholder="Search ${all.length} technologies" aria-label="Search technologies"><select id="ex-cat" aria-label="Category"><option value="">All categories</option>${cats.map((c) => `<option>${esc(c.name)}</option>`).join('')}</select><select id="ex-lvl" aria-label="Skill label"><option value="">All labels</option>${levels.map((l) => `<option>${l}</option>`).join('')}<option value="-">No label</option></select><button type="button" class="lg-btn alt" id="ex-all">Expand all</button></div>
<p id="ex-count" class="ex25-note" role="status"></p>
<div class="ex25-cats">${cats.map((c) => `<details class="ex25-cat" data-cat="${esc(c.name)}"><summary><b>${esc(c.name)}</b><small>${c.items.length}</small></summary><p>${esc(c.blurb)}</p><ul>${c.items.map((n) => { const l = all.find((e) => e.name === n && e.category === c.name).level; return `<li data-n="${esc(n.toLowerCase())}" data-l="${l || '-'}"><span>${esc(n)}</span>${l ? `<em>${esc(l)}</em>` : ''}</li>`; }).join('')}</ul></details>`).join('')}</div>
<p class="ex25-note">Labels: ${levels.join(', ')}. Every label is assigned only from evidence in shipped work; the others are left unlabelled on purpose.</p></section>
<section id="ex-capabilities" class="ex25-sec"><h2>Development capabilities</h2><div class="ex25-grid">${Object.entries(CAPABILITIES).map(([k, v]) => `<article class="ex25-card3d"><h3>${esc(k)}</h3>${chips(v)}</article>`).join('')}</div></section>
<section id="ex-business" class="ex25-sec"><h2>Business and entrepreneurship</h2><p>Technology and business ideas work best together: a business idea says what is worth building and for whom, and technology makes it real, repeatable and scalable. I work on both sides, so a product is shaped by the market it serves as much as by the code behind it.</p>${chips(BUSINESS)}<h3>Marketing and branding</h3>${chips(MARKETING)}</section>
<section id="ex-company" class="ex25-sec"><h2>ClickDev Inc.</h2><p>Founder: Tanay Sardar &middot; Position: Founder &amp; Chief Executive Officer &middot; Industry: Technology, Software Development and Digital Innovation.</p><div class="ex25-grid">${COMPANY.map(([k, v]) => `<article class="ex25-card3d"><h3>${esc(k)}</h3><p>${esc(v)}</p></article>`).join('')}</div></section>
<section id="ex-projects" class="ex25-sec"><h2>Projects and digital products</h2><div class="ex25-grid">${PROJECTS.map((p) => `<article class="ex25-card3d ex25-proj"><span class="ex25-st">${esc(p.st)}</span><h3>${esc(p.n)}</h3><em>${esc(p.cat)}</em><p>${esc(p.d)}</p><p><b>Stack:</b> ${esc(p.stack)}</p>${chips(p.f)}${p.url ? `<p><a class="lg-btn" href="${esc(p.url)}" rel="noopener">Open live website</a></p>` : ''}</article>`).join('')}</div><p class="ex25-note">More applications, websites and experiments will be added here as they are released.</p></section>
<section id="ex-journey" class="ex25-sec"><h2>Founder journey</h2><ol class="ex25-line">${JOURNEY.map(([k, v]) => `<li><b>${esc(k)}</b><span>${esc(v)}</span></li>`).join('')}</ol><h3>What I want to do</h3>${chips(AMBITIONS)}<p class="ex25-note">This is a story of direction and intent. It contains no dates, awards or personal events that have not been provided.</p></section>
<section id="ex-structure" class="ex25-sec"><h2>Organizational structure</h2><div class="ex25-org"><div class="ex25-node top"><b>${esc(m.name)}</b><span>Founder &amp; Chief Executive Officer</span></div><div class="ex25-tier"><div class="ex25-node"><b>Technology</b><span>Engineering, product, security, infrastructure</span></div><div class="ex25-node"><b>Business</b><span>Growth, marketing, sales, partnerships</span></div><div class="ex25-node"><b>Operations</b><span>Finance, people, support, legal</span></div></div></div>
<p class="ex25-note"><strong>Planned structure, not current staff.</strong> The departments and designations below are roles the organisation could have as it grows. Only people listed on the <a href="/team">Team page</a> are verified members.</p><h3>Possible departments</h3>${chips(DEPARTMENTS)}<h3>Possible designations</h3>${chips(DESIGNATIONS)}</section>
<section id="ex-vision" class="ex25-sec"><h2>Vision, mission and philosophy</h2><div class="ex25-grid"><article class="ex25-card3d"><h3>Personal vision</h3><p>${esc(VISION)}</p></article><article class="ex25-card3d"><h3>Personal mission</h3><p>${esc(MISSION)}</p></article></div><h3>Long-term goals</h3>${chips(GOALS)}<div class="ex25-quotes">${QUOTES.map((q) => `<blockquote>${esc(q)}</blockquote>`).join('')}</div></section>
</div>`;
}

function personLd(m, b, url) {
  const same = Object.entries(m.links || {}).filter(([k, v]) => k !== 'email' && /^https?:\/\//.test(v)).map(([, v]) => v);
  return [
    { '@context': 'https://schema.org', '@type': 'Person', '@id': `${url}#person`, name: m.name, jobTitle: 'Founder & Chief Executive Officer', url, description: BIO[0], worksFor: { '@type': 'Organization', name: 'ClickDev Inc.' }, knowsAbout: INTERESTS, ...(same.length ? { sameAs: same } : {}) },
    { '@context': 'https://schema.org', '@type': 'Organization', name: 'ClickDev Inc.', url: url.replace(/\/team\/.*$/, '') || url, founder: { '@id': `${url}#person` }, description: 'Technology company focused on software development and digital innovation.' },
  ];
}

function biographyText(m, stats) {
  const L = [];
  L.push(`${m.name}`, 'Founder & Chief Executive Officer, ClickDev Inc.', 'Founder of ZOVO Seller', '', 'BIOGRAPHY', ...BIO, '', 'IDENTITY', ...IDENTITY.map((x) => `- ${x}`), '', 'INTERESTS', ...INTERESTS.map((x) => `- ${x}`), '', 'CORE COMPETENCIES', ...COMPETENCIES.map(([n, d]) => `- ${n}: ${d}`), '', 'LEADERSHIP AREAS', ...Object.entries(LEADERSHIP).map(([k, v]) => `- ${k}: ${v.join(', ')}`), '', 'COMPANY: CLICKDEV INC.', ...COMPANY.map(([k, v]) => `- ${k}: ${v}`), '', 'PROJECTS', ...PROJECTS.map((p) => `- ${p.n} (${p.st}): ${p.d}${p.url ? ' ' + p.url : ''}`), '', 'VISION', VISION, '', 'MISSION', MISSION, '', 'PHILOSOPHY', ...QUOTES.map((q) => `"${q}"`), '', `Technology catalog: ${stats.catalog} entries in ${catalog.CATEGORIES.length} categories. This is the size of the catalog, not a count of mastered technologies.`);
  return L.join('\n');
}

module.exports = { render, personLd, biographyText, points, stats: (extra) => ({ projects: PROJECTS.length, deployed: PROJECTS.filter((p) => /^Deployed/.test(p.st)).length, catalog: catalog.total(), team: 0, ...extra }), PROJECTS };

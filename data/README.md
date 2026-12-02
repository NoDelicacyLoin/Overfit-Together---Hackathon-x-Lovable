# Scenario Assumptions & Business Logic

To effectively demonstrate the capabilities of the AI ROI Dashboard, we established a fictional company profile and built specific business assumptions around the dataset. These scenarios are designed to address the core challenge: **distinguishing genuine business value from hidden costs and quality drops.**

## 🏢 Fictional Company Profile
- **Company Name:** Northwind Tech Solutions
- **Company Size:** 150 employees (Mid-sized Enterprise)
- **Annual AI Budget:** £50,000
- **Context:** The CTO and CFO have purchased various AI tools across different departments over the past 12 months. However, they suspect that high usage does not necessarily mean high ROI. They need a dashboard to audit this spending.

## 🎬 The 3 Business Scenarios (The "Scripts")

### Scenario 1: Customer Support (The "Win")
- **Assumption:** The company implemented an AI chatbot (like Zendesk AI) to handle Tier-1 customer queries.
- **Business Logic:** The AI successfully deflects 60% of basic tickets. Human agents are freed up to handle complex issues. 
- **Outcome:** Productivity increases (+5.4%), and overall human error in responses drops (-5.4%). The ROI here is clearly positive. 
- **Dashboard Trigger:** Green metrics. 
- **CFO Conclusion:** Maintain or expand the AI subscription for this department.

### Scenario 2: Engineering (The "Hidden Cost / Quality Drop")
- **Assumption:** Developers are heavily using an AI coding assistant (like GitHub Copilot).
- **Business Logic:** The AI helps write code much faster, leading to a massive spike in committed lines of code and apparent productivity (+26.0%). However, because the code is generated so quickly without deep human review, bugs and vulnerabilities increase significantly.
- **Outcome:** The error rate spikes by +64.9%. The time saved in writing code is completely negated by the time spent debugging and fixing QA failures. 
- **Dashboard Trigger:** Red warning alert.
- **CFO Conclusion:** Usage is high, but actual value is negative due to rework costs. The company needs to invest in AI code review tools or mandate human oversight, rather than just buying more seats.

### Scenario 3: Sales (The "Waste")
- **Assumption:** The Sales team bought an expensive AI email outreach and automation tool.
- **Business Logic:** Despite the high monthly cost, the sales team struggles to integrate it into their workflow. The AI-generated emails feel too robotic, and conversion rates remain flat.
- **Outcome:** Productivity change is negligible (+1.9%), and error rates remain slightly elevated (+1.6%). The tool is severely underutilized.
- **Dashboard Trigger:** Grey "Idle" alert. 
- **CFO Conclusion:** Cut the budget. Cancel the subscription and reallocate funds to tools with proven ROI.

## 🛡️ How We Handle the Challenge's "Watch Out For"
1.  **Measuring real outcomes, not activity:** We don't just show "API calls" or "prompts generated." We tie usage directly to *Productivity Change* and *Error Rate*.
2.  **Flagging hidden costs:** Scenario 2 (Engineering) perfectly highlights how a quality drop creates hidden rework costs that are invisible on a standard SaaS billing dashboard.
3.  **Unintended impacts on quality:** Our error rate metric directly addresses this. 

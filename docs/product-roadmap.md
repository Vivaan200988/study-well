# Studywell development roadmap

## Baseline audit · 1 December 2026

Version 22 uses React, a hosted Worker with D1 and R2, and a separate Python/SQLite implementation. Private material, quiz results, exam dates and published revision tasks already reach the learner workspace. The owner report already returns account counts, course enrolment, daily quiz results and support requests. The initial dashboard buries the next study task in the progress screen, and owner tools share a long, fully expanded menu. These two problems can be addressed using existing authenticated data.

## Delivery order

| Priority | Work | Acceptance evidence |
| --- | --- | --- |
| Current cycle | Surface a single explained next task on Home and Progress. Organize the owner console around its report, searchable navigation and most-used workflows. | Exercise the learner action, owner navigation, report filters and data isolation on disposable accounts. |
| Next | Extend verified syllabus discovery beyond the indexed curricula. Resolve institution, awarding body, branch, cohort and period before attaching a source. Keep the last verified edition and expose conflicts for review. | Fixtures for an annual course, an eight-semester course, affiliation ambiguity, a changed document and an unavailable source. Compare subjects and unit boundaries against the official documents. |
| Next | Verify teachers and strengthen community reporting, blocking and invite controls. | Exercise both APIs with two unrelated accounts and a class member. Confirm that revoked access cuts off further contact and file reads. |
| Learning | Build on the existing planner, mistake notebook and assessments with spaced recall, deadline conflicts, backlog scheduling and institution-specific grade rules. Evaluate descriptive grading, alternate solutions, regional languages and scanned equations against reviewed material. | Published rubrics and grading fixtures, scheduling boundary tests, consent checks and measured accuracy. |
| Tools and careers | Ship individual calculators, simulations, accessible offline study flows and career tools as tested vertical slices. Verify opportunity source, eligibility and expiry before display. | Reference calculations, keyboard/mobile tests, offline data isolation and expired-listing checks. |
| Operations | Extend moderation, delegated access, recovery drills, observability and institution plans. Stage payments separately when a gateway is configured. | Restore to a disposable environment. Verify signed payment events, retries, refunds and access expiry in the gateway sandbox before launch. |

Each cycle should record its verified release, failures and outstanding dependencies in [the continuation log](continuation.md). Existing implementation detail is in [AI configuration](studywell-ai.md), [academic source coverage](pharmacy-curriculum.md), [administration](admin-implementation.md) and [security and performance](ASSESSMENT.md).

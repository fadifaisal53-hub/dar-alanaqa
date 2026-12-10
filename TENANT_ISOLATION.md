# Tenant Isolation

Resources scoped by owner_id: documents, visualizations, agent runs, flashcards, exams, jobs. List/get/delete operations filter by authenticated user. Child resources validate parent ownership via document_id.

Cross-tenant access returns 404/empty results. Client-supplied owner_id is ignored.
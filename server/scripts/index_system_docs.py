from app.observability import init_sentry

init_sentry("indexer")

from app.db.vector_store import add_documents, load_documents


def main() -> None:
    """ **inputs**: none. **returns**: none. prints the number of research chunks written """
    written = add_documents(load_documents())
    print(f"indexed {written} new or updated research chunks")


if __name__ == "__main__":
    main()

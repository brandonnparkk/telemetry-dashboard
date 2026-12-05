import threading

from tests.helpers import reading, total


def test_concurrent_duplicates_store_exactly_one(client):  # R13
    barrier = threading.Barrier(2)
    codes: list[int] = []

    def post() -> None:
        barrier.wait()  # both threads send at the same time
        codes.append(client.post("/telemetry", json=reading()).status_code)

    threads = [threading.Thread(target=post) for _ in range(2)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()

    assert sorted(codes) == [201, 409]
    assert total(client) == 1

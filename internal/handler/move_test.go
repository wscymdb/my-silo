package handler

import (
	"net/http"
	"testing"
)

func TestMoveItems(t *testing.T) {
	f := newTextFixture(t)
	f.router.POST("/api/items/move", f.handler.MoveItems)
	f.router.PATCH("/api/items/:id", f.handler.UpdateItem)
	if _, err := f.handler.db.Exec(`
		INSERT INTO items (id, name, is_dir, parent_id, stored_path) VALUES
		('source', 'source', 1, NULL, ''),
		('child', 'child', 1, 'source', ''),
		('dest', 'dest', 1, NULL, ''),
		('a', 'a.md', 0, 'source', 'uploads/a.md'),
		('b', 'b.txt', 0, 'source', 'uploads/b.txt')
	`); err != nil {
		t.Fatal(err)
	}

	move := func(ids []string, parentID string, want int) {
		t.Helper()
		res := f.request(http.MethodPost, "/api/items/move", map[string]any{"ids": ids, "parent_id": parentID}, false)
		if res.Code != want {
			t.Fatalf("status = %d, want %d: %s", res.Code, want, res.Body.String())
		}
	}
	checkItem := func(id, parentID, storedPath string) {
		t.Helper()
		var parent, path string
		err := f.handler.db.QueryRow("SELECT COALESCE(parent_id, ''), stored_path FROM items WHERE id = ?", id).Scan(&parent, &path)
		if err != nil || parent != parentID || path != storedPath {
			t.Fatalf("%s parent = %q, path = %q, err = %v", id, parent, path, err)
		}
	}
	move([]string{"a", "missing"}, "dest", http.StatusNotFound)
	checkItem("a", "source", "uploads/a.md")
	move([]string{"a"}, "b", http.StatusNotFound)
	move([]string{"source"}, "source", http.StatusConflict)
	move([]string{"a", "source"}, "child", http.StatusConflict)
	checkItem("a", "source", "uploads/a.md")

	res := f.request(http.MethodPatch, "/api/items/source", map[string]string{"parent_id": "child"}, false)
	if res.Code != http.StatusConflict {
		t.Fatal(res.Code, res.Body.String())
	}
	move([]string{"source"}, "dest", http.StatusOK)
	checkItem("child", "source", "")
	move([]string{"a", "b"}, "", http.StatusOK)
	checkItem("a", "", "uploads/a.md")
	checkItem("b", "", "uploads/b.txt")
}

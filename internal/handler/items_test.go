package handler

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/gin-gonic/gin"
	"my-silo/internal/config"
	"my-silo/internal/database"
)

func TestDeleteItemRemovesOnlyEmptyUploadSubdirectory(t *testing.T) {
	f := newTextFixture(t)
	f.router.DELETE("/api/items/:id", f.handler.DeleteItem)

	uploads := filepath.Join(f.root, "uploads")
	bucket := filepath.Join(uploads, "a1")
	if err := os.Mkdir(bucket, 0755); err != nil {
		t.Fatal(err)
	}
	for _, file := range []struct{ id, path string }{
		{"a100000001", filepath.Join("a1", "a100000001.txt")},
		{"a100000002", filepath.Join("a1", "a100000002.txt")},
		{"legacy", "legacy.txt"},
	} {
		if err := os.WriteFile(filepath.Join(uploads, file.path), []byte("hello"), 0644); err != nil {
			t.Fatal(err)
		}
		if _, err := f.handler.db.Exec("INSERT INTO items (id, name, stored_path) VALUES (?, ?, ?)",
			file.id, filepath.Base(file.path), filepath.Join("uploads", file.path)); err != nil {
			t.Fatal(err)
		}
	}
	deleteFile := func(id string) {
		t.Helper()
		res := f.request("DELETE", "/api/items/"+id, nil, false)
		if res.Code != 200 {
			t.Fatal(res.Code, res.Body.String())
		}
	}

	deleteFile("a100000001")
	if _, err := os.Stat(filepath.Join(bucket, "a100000002.txt")); err != nil {
		t.Fatal(err)
	}
	deleteFile("a100000002")
	if _, err := os.Stat(bucket); !os.IsNotExist(err) {
		t.Fatalf("expected empty upload subdirectory to be removed, got %v", err)
	}
	deleteFile("legacy")
	if info, err := os.Stat(uploads); err != nil || !info.IsDir() {
		t.Fatalf("expected upload root to remain, got %v", err)
	}
}

func TestListItemsValidatesParentDirectory(t *testing.T) {
	gin.SetMode(gin.TestMode)
	root := t.TempDir()
	db, err := database.InitDB(root)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	if _, err := db.Exec("INSERT INTO items (id, name, is_dir) VALUES ('folder', '空目录', 1), ('file', 'note.txt', 0), ('deleted', '已删除目录', 1)"); err != nil {
		t.Fatal(err)
	}
	handler := NewItemsHandler(db, &config.Config{DataDir: root})
	router := gin.New()
	router.GET("/api/items", handler.ListItems)
	router.DELETE("/api/items/:id", handler.DeleteItem)
	deleted := httptest.NewRecorder()
	router.ServeHTTP(deleted, httptest.NewRequest("DELETE", "/api/items/deleted", nil))
	if deleted.Code != 200 {
		t.Fatal(deleted.Code, deleted.Body.String())
	}
	for _, tc := range []struct {
		parent string
		status int
	}{
		{"", 200}, {"root", 200}, {"folder", 200},
		{"missing", 404}, {"file", 404}, {"deleted", 404},
	} {
		t.Run(tc.parent, func(t *testing.T) {
			response := httptest.NewRecorder()
			router.ServeHTTP(response, httptest.NewRequest("GET", "/api/items?parent_id="+tc.parent, nil))
			if response.Code != tc.status {
				t.Fatal(response.Code, response.Body.String())
			}
			if tc.parent == "folder" {
				var result struct {
					CurrentID   string            `json:"current_id"`
					Breadcrumbs []json.RawMessage `json:"breadcrumbs"`
					Items       []json.RawMessage `json:"items"`
				}
				if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
					t.Fatal(err)
				}
				if result.CurrentID != "folder" || len(result.Breadcrumbs) != 1 || len(result.Items) != 0 {
					t.Fatal(response.Body.String())
				}
			}
		})
	}
}

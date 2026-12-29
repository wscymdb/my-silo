package handler

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestEmptyMarkdownUploadCanBeEdited(t *testing.T) {
	f := newTextFixture(t)
	f.router.POST("/api/items/upload", f.handler.UploadFiles)

	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	if _, err := writer.CreateFormFile("files", "笔记.md"); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/items/upload", &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	res := httptest.NewRecorder()
	f.router.ServeHTTP(res, req)
	if res.Code != http.StatusOK {
		t.Fatal(res.Code, res.Body.String())
	}
	var result struct {
		Uploaded []struct {
			ID string `json:"id"`
		} `json:"uploaded"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil || len(result.Uploaded) != 1 {
		t.Fatal(res.Body.String(), err)
	}

	path := "/api/items/" + result.Uploaded[0].ID + "/content"
	file := decodedText(t, f.request(http.MethodGet, path, nil, true))
	if file["name"] != "笔记.md" || file["format"] != "markdown" || file["content"] != "" {
		t.Fatal(file)
	}
	saved := decodedText(t, f.request(http.MethodPut, path, map[string]any{
		"content": "# 笔记",
		"version": file["version"],
	}, true))
	if saved["content"] != "# 笔记" {
		t.Fatal(saved)
	}
}

func TestUploadRejectsDeletedDirectoryAndPreflightsSize(t *testing.T) {
	f := newTextFixture(t)
	f.handler.cfg.MaxSizeMB = 1
	f.router.POST("/api/items/upload", f.handler.UploadFiles)
	f.router.POST("/api/items/folder", f.handler.CreateFolder)
	settings := NewSettingsHandler(f.handler.db, f.handler.cfg)
	f.router.GET("/api/settings", settings.GetSettings)
	f.router.PATCH("/api/settings", settings.UpdateSettings)
	if _, err := f.handler.db.Exec("INSERT INTO items (id,name,is_dir) VALUES ('valid','valid',1),('file','file.txt',0)"); err != nil {
		t.Fatal(err)
	}
	upload := func(parent string, large bool) *httptest.ResponseRecorder {
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		writer.WriteField("parent_id", parent)
		file, _ := writer.CreateFormFile("files", "small.txt")
		file.Write([]byte("hello"))
		if large {
			file, _ = writer.CreateFormFile("files", "large.bin")
			file.Write(bytes.Repeat([]byte("x"), 1024*1024+1))
		}
		writer.Close()
		req := httptest.NewRequest("POST", "/api/items/upload", &body)
		req.Header.Set("Content-Type", writer.FormDataContentType())
		response := httptest.NewRecorder()
		f.router.ServeHTTP(response, req)
		return response
	}
	for _, parent := range []string{"missing", "file"} {
		res := upload(parent, false)
		if res.Code != 404 {
			t.Fatal(res.Code, res.Body.String())
		}
		res = f.request("POST", "/api/items/folder", map[string]string{"parent_id": parent, "name": "child"}, false)
		if res.Code != 404 {
			t.Fatal(res.Code, res.Body.String())
		}
	}
	res := upload("valid", true)
	if res.Code != 413 {
		t.Fatal(res.Code, res.Body.String())
	}
	entries, err := os.ReadDir(filepath.Join(f.root, "uploads"))
	if err != nil || len(entries) != 0 {
		t.Fatal(entries, err)
	}
	res = upload("valid", false)
	if res.Code != 200 {
		t.Fatal(res.Code, res.Body.String())
	}
	var parent string
	if err := f.handler.db.QueryRow("SELECT parent_id FROM items WHERE name='small.txt'").Scan(&parent); err != nil || parent != "valid" {
		t.Fatal(parent, err)
	}
	res = f.request("GET", "/api/settings", nil, false)
	var result struct {
		Settings map[string]any `json:"settings"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.Settings["max_size_mb"] != float64(1) {
		t.Fatal(result.Settings)
	}

	res = f.request("PATCH", "/api/settings", map[string]int{"max_size_mb": 2}, false)
	if res.Code != 200 {
		t.Fatal(res.Code, res.Body.String())
	}
	res = f.request("PATCH", "/api/settings", map[string]int{"max_size_mb": 0}, false)
	if res.Code != 400 {
		t.Fatal(res.Code, res.Body.String())
	}
	res = f.request("GET", "/api/settings", nil, false)
	if err := json.Unmarshal(res.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if result.Settings["max_size_mb"] != float64(2) {
		t.Fatal(result.Settings)
	}
	res = upload("valid", true)
	if res.Code != 200 {
		t.Fatal(res.Code, res.Body.String())
	}
}

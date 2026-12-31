package handler

import (
	"database/sql"
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"
)

func (h *ItemsHandler) MoveItems(c *gin.Context) {
	var req struct {
		IDs      []string `json:"ids" binding:"required,min=1,dive,required"`
		ParentID *string  `json:"parent_id" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "请选择要移动的项目和目标目录"})
		return
	}

	h.contentMu.Lock()
	defer h.contentMu.Unlock()
	if h.moveItems(c, req.IDs, *req.ParentID) {
		c.JSON(http.StatusOK, gin.H{"message": "移动成功"})
	}
}

// moveItems must be called with contentMu held.
func (h *ItemsHandler) moveItems(c *gin.Context, ids []string, parentID string) bool {
	ctx := c.Request.Context()
	fail := func(status int, message string) bool {
		c.JSON(status, gin.H{"error": message})
		return false
	}
	tx, err := h.db.BeginTx(ctx, nil)
	if err != nil {
		return fail(http.StatusInternalServerError, "移动失败")
	}
	defer tx.Rollback()

	selected := make(map[string]bool, len(ids))
	for _, id := range ids {
		selected[id] = true
	}

	visited := make(map[string]bool)
	for id := parentID; id != "" && id != "root"; {
		if selected[id] {
			return fail(http.StatusConflict, "不能移动到选中的文件夹或其子目录")
		}
		if visited[id] {
			return fail(http.StatusConflict, "目标目录存在循环引用")
		}
		visited[id] = true

		var isDir bool
		var parent sql.NullString
		err := tx.QueryRowContext(ctx, "SELECT is_dir, parent_id FROM items WHERE id = ?", id).Scan(&isDir, &parent)
		if errors.Is(err, sql.ErrNoRows) || (err == nil && !isDir) {
			return fail(http.StatusNotFound, "目标目录不存在")
		}
		if err != nil {
			return fail(http.StatusInternalServerError, "读取目标目录失败")
		}
		id = parent.String
	}

	var destination any
	if parentID != "" && parentID != "root" {
		destination = parentID
	}
	for id := range selected {
		result, err := tx.ExecContext(ctx, "UPDATE items SET parent_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", destination, id)
		if err != nil {
			return fail(http.StatusInternalServerError, "移动失败")
		}
		count, err := result.RowsAffected()
		if err != nil {
			return fail(http.StatusInternalServerError, "移动失败")
		}
		if count == 0 {
			return fail(http.StatusNotFound, "要移动的项目不存在，请刷新列表后重试")
		}
	}
	if err := tx.Commit(); err != nil {
		return fail(http.StatusInternalServerError, "移动失败")
	}
	return true
}

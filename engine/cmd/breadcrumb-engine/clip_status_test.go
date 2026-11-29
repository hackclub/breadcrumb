package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/hackclub/breadcrumb/engine/internal/library"
)

func TestClipShowsLocalOnlyOnceItsScreenshotsAreDeletedOnTheWeb(t *testing.T) {
	kept := map[string]bool{}
	asked, status := 0, 200
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/screenshots/status" {
			io.WriteString(w, `{"ok":true}`)
			return
		}
		asked++
		if r.Header.Get("Authorization") == "" {
			t.Error("status check is not signed in")
		}
		var input struct {
			Captures []clipFrame `json:"captures"`
		}
		json.NewDecoder(r.Body).Decode(&input)
		if status != 200 {
			w.WriteHeader(status)
			return
		}
		result := []string{}
		for _, frame := range input.Captures {
			if frame.Date == 0 {
				t.Error("frame date missing")
			}
			if kept[frame.ID] {
				result = append(result, frame.ID)
			}
		}
		json.NewEncoder(w).Encode(map[string]any{"kept": result})
	}))
	defer server.Close()
	e := syncFixture(t, server.URL)
	id, err := e.lib.Save(uuid(), "Synthetic clip", 0, library.Timestamp(time.Now().Add(time.Minute)))
	if err != nil {
		t.Fatal(err)
	}
	clip, _ := e.lib.MarkClipUpload(id)
	if err = e.queueClipScreenshots(clip); err != nil {
		t.Fatal(err)
	}
	uploaded := func() bool { return e.lib.Index.Clips[0].UploadScreenshots }
	check := func() { e.clipCheck = time.Time{}; e.checkClipScreenshots() }
	// Screenshots still waiting to upload are not checked.
	check()
	if asked != 0 || !uploaded() {
		t.Fatalf("checked a clip that is still uploading: asked=%d", asked)
	}
	for i := 0; i < 4; i++ {
		e.syncOnce()
	}
	if len(e.syncScreenshots) != 0 {
		t.Fatalf("clip did not upload: %s", e.syncError)
	}
	kept[clip.FrameIDs[0]] = true
	check()
	if asked != 1 || !uploaded() {
		t.Fatal("a clip with a screenshot left on the server lost its upload status")
	}
	// Checks are spaced out.
	e.checkClipScreenshots()
	if asked != 1 {
		t.Fatal("checked again too soon")
	}
	delete(kept, clip.FrameIDs[0])
	status = 404
	check()
	if !uploaded() {
		t.Fatal("an older server changed the clip")
	}
	status = 200
	check()
	if uploaded() {
		t.Fatal("clip still shows uploaded after its screenshots were deleted")
	}
	// It can be uploaded again.
	if clip, err = e.lib.MarkClipUpload(id); err != nil || !clip.UploadScreenshots {
		t.Fatal(err)
	}
}

func TestWithdrawnClipScreenshotsNeverUpload(t *testing.T) {
	screenshots, status := 0, 200
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var capture queuedCapture
		json.NewDecoder(r.Body).Decode(&capture)
		if len(capture.Payload.JPEG) > 0 || capture.Payload.JPEGRef != "" {
			screenshots++
			if status != 200 {
				w.WriteHeader(status)
				return
			}
		}
		io.WriteString(w, `{"ok":true}`)
	}))
	defer server.Close()
	e := syncFixture(t, server.URL)
	save := func(name string) library.Clip {
		id, err := e.lib.Save(uuid(), name, 0, library.Timestamp(time.Now().Add(time.Minute)))
		if err != nil {
			t.Fatal(err)
		}
		clip, _ := e.lib.MarkClipUpload(id)
		if err = e.queueClipScreenshots(clip); err != nil {
			t.Fatal(err)
		}
		return clip
	}
	// Deleting a clip before its captures sync withdraws its screenshots.
	clip := save("Deleted clip")
	if _, err := e.dispatch("deleteClip", json.RawMessage(`{"id":"`+clip.ID+`"}`)); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 4; i++ {
		e.syncOnce()
	}
	files, _ := os.ReadDir(filepath.Join(e.syncProfile, "screenshots"))
	if screenshots != 0 || len(e.syncScreenshots) != 0 || len(files) != 0 {
		t.Fatalf("deleted clip still uploads: sent=%d queued=%d files=%d", screenshots, len(e.syncScreenshots), len(files))
	}
	// A frame shared with another uploading clip stays queued.
	first, second := save("First"), save("Second")
	e.dispatch("deleteClip", json.RawMessage(`{"id":"`+first.ID+`"}`))
	if len(e.syncScreenshots) != len(second.FrameIDs) {
		t.Fatalf("shared frames were withdrawn: %d", len(e.syncScreenshots))
	}
	// A revoked connection stops screenshot retries and asks the person to sign in.
	status = 401
	for i := 0; i < 4 && e.credentials.AutoSync; i++ {
		e.syncOnce()
	}
	if e.credentials.AutoSync || !strings.Contains(e.syncError, "Sign in again") {
		t.Fatalf("revoked screenshot upload kept retrying: %q", e.syncError)
	}
}

func TestScreenshotJobsForDeletedCapturesAreDropped(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		io.WriteString(w, `{"ok":true}`)
	}))
	defer server.Close()
	e := syncFixture(t, server.URL)
	e.credentials.SyncPaused = true
	id, _ := e.lib.Save(uuid(), "Clip", 0, library.Timestamp(time.Now().Add(time.Minute)))
	clip, _ := e.lib.MarkClipUpload(id)
	e.queueClipScreenshots(clip)
	// The captures are deleted before they ever sync.
	if err := e.lib.DeleteSince(0); err != nil {
		t.Fatal(err)
	}
	e.credentials.SyncPaused = false
	e.syncOnce()
	if len(e.syncScreenshots) != 0 || e.syncState()["screenshotsPending"] != 0 {
		t.Fatalf("screenshot jobs wait forever for deleted captures: %d", len(e.syncScreenshots))
	}
}

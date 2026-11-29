package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"golang.org/x/oauth2"
	"io"
	"net/http"
	"strings"
	"time"
)

const clipCheckInterval = 5 * time.Minute

type clipFrame struct {
	ID   string  `json:"id"`
	Date float64 `json:"date"`
}

// keptScreenshots asks the server which of these captures still have a screenshot.
func keptScreenshots(ctx context.Context, c credentials, frames []clipFrame) ([]string, error) {
	data, err := json.Marshal(map[string]any{"captures": frames})
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", strings.TrimRight(c.Server, "/")+"/v1/screenshots/status", bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.Token)
	client := oauthHTTPContext(ctx).Value(oauth2.HTTPClient).(*http.Client)
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != 200 {
		return nil, &apiError{resp.StatusCode, string(body)}
	}
	var result struct {
		Kept []string `json:"kept"`
	}
	if err = json.Unmarshal(body, &result); err != nil {
		return nil, err
	}
	if result.Kept == nil {
		return nil, errors.New("Invalid screenshot status")
	}
	return result.Kept, nil
}

// checkClipScreenshots notices when every screenshot of an uploaded clip was deleted on the
// web, so the clip shows as saved on this computer only and can be uploaded again.
// Clips with screenshots still waiting to upload are left alone.
func (e *engine) checkClipScreenshots() {
	e.mu.Lock()
	c := e.credentials
	if e.demo || !c.AutoSync || c.Token == "" || time.Since(e.clipCheck) < clipCheckInterval {
		e.mu.Unlock()
		return
	}
	if expiry, err := time.Parse(time.RFC3339, c.Expires); err == nil && time.Until(expiry) < 90*time.Second {
		// Capture sync renews the connection first.
		e.mu.Unlock()
		return
	}
	if err := e.loadSync(c); err != nil {
		e.mu.Unlock()
		return
	}
	e.clipCheck = time.Now()
	dates := map[string]float64{}
	for _, row := range e.lib.Index.Observations {
		dates[row.ID()] = row.Date()
	}
	type candidate struct {
		id     string
		frames []clipFrame
	}
	clips := []candidate{}
	for _, clip := range e.lib.Index.Clips {
		if !clip.UploadScreenshots || e.clipUploading(clip.FrameIDs) {
			continue
		}
		frames := []clipFrame{}
		for _, id := range clip.FrameIDs {
			if date, ok := dates[id]; ok && len(id) == 36 {
				frames = append(frames, clipFrame{id, date})
			}
		}
		if len(frames) > 0 {
			clips = append(clips, candidate{clip.ID, frames})
		}
	}
	e.mu.Unlock()
	if len(clips) == 0 {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	for _, clip := range clips {
		kept := false
		for start := 0; start < len(clip.frames) && !kept; start += 100 {
			batch := clip.frames[start:min(start+100, len(clip.frames))]
			remaining, err := keptScreenshots(ctx, c, batch)
			if err != nil {
				// Older servers and network errors leave every clip as it is.
				return
			}
			kept = len(remaining) > 0
		}
		if kept {
			continue
		}
		e.mu.Lock()
		if e.credentials.Token == c.Token {
			for _, current := range e.lib.Index.Clips {
				// The person may have uploaded the clip again while we were asking.
				if current.ID == clip.id && current.UploadScreenshots && !e.clipUploading(current.FrameIDs) {
					_ = e.lib.ClearClipUpload(clip.id)
				}
			}
		}
		e.mu.Unlock()
	}
}

// Called with the engine locked.
func (e *engine) clipUploading(frameIDs []string) bool {
	for _, id := range frameIDs {
		if e.syncScreenshots[digestString(id)] != "" {
			return true
		}
	}
	return false
}

package dev.sketchizi.features;

import dev.sketchizi.auth.SketchiziPrincipal;
import dev.sketchizi.auth.role.AuthenticatedUser;
import dev.sketchizi.auth.role.UserRoleService;
import java.util.*;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
public class CommunityController {
  private final JdbcTemplate jdbc;
  private final UserRoleService roles;
  public CommunityController(JdbcTemplate jdbc, UserRoleService roles) {
    this.jdbc = jdbc;
    this.roles = roles;
  }
  private ResponseEntity<?> ok(Object body) { return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body); }
  private ResponseEntity<?> error(int status, String code, String message) { return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(Map.of("code", code, "error", message)); }
  private String subject(OidcUser user) { return user == null ? null : user.getSubject(); }
  private String displayName(OidcUser user) { String n = user.getFullName(); if (n == null || n.isBlank()) n = user.getEmail(); if (n == null || n.isBlank()) n = "Sketchizi user"; return n.length() > 255 ? n.substring(0,255) : n; }
  private boolean admin(OidcUser user) {
    if (user == null) return false;
    AuthenticatedUser identity = user instanceof SketchiziPrincipal p ? AuthenticatedUser.from(p)
        : new AuthenticatedUser("google", user.getSubject(), user.getEmail(), !Boolean.FALSE.equals(user.getEmailVerified()));
    return roles.isConfiguredAdmin(identity);
  }
  private Map<String,Object> review(Map<String,Object> row) { return row; }

  @GetMapping("/api/reviews")
  public ResponseEntity<?> reviews(@RequestParam(defaultValue="newest") String sort, @RequestParam(defaultValue="0") int page, @RequestParam(defaultValue="10") int size) {
    if (!Set.of("newest","highest").contains(sort) || page < 0 || size < 1) return error(400,"invalid_request","Invalid review listing parameters.");
    size = Math.min(size, 50); String order = sort.equals("highest") ? "rating DESC, published_at DESC" : "published_at DESC";
    Integer total = jdbc.queryForObject("SELECT COUNT(*) FROM sketchizi_ai.reviews WHERE status='PUBLISHED' AND deleted_at IS NULL", Integer.class);
    List<Map<String,Object>> items = jdbc.queryForList("SELECT id, display_name AS \"displayName\", rating, title, body, published_at AS \"publishedAt\" FROM sketchizi_ai.reviews WHERE status='PUBLISHED' AND deleted_at IS NULL ORDER BY " + order + " LIMIT ? OFFSET ?", size, page*size);
    return ok(Map.of("items",items,"page",page,"size",size,"totalItems",total == null ? 0 : total,"totalPages",(int)Math.ceil((total == null ? 0 : total)/(double)size)));
  }
  @GetMapping("/api/reviews/summary")
  public ResponseEntity<?> reviewSummary() {
    Map<String,Object> aggregate = jdbc.queryForMap("SELECT COALESCE(AVG(rating),0) AS average, COUNT(*) AS count FROM sketchizi_ai.reviews WHERE status='PUBLISHED' AND deleted_at IS NULL");
    List<Map<String,Object>> distribution = jdbc.queryForList("SELECT rating, COUNT(*) AS count FROM sketchizi_ai.reviews WHERE status='PUBLISHED' AND deleted_at IS NULL GROUP BY rating ORDER BY rating DESC");
    Map<Integer,Long> counts = new LinkedHashMap<>(); for (int r=5;r>=1;r--) counts.put(r,0L); for (Map<String,Object> row: distribution) counts.put(((Number)row.get("rating")).intValue(), ((Number)row.get("count")).longValue());
    return ok(Map.of("average",aggregate.get("average"),"count",aggregate.get("count"),"distribution",counts));
  }
  @PostMapping("/api/reviews")
  public ResponseEntity<?> createReview(@AuthenticationPrincipal OidcUser user, @RequestBody Map<String,Object> body) {
    if (user == null) return error(401,"authentication_required","Sign in with Google to write a review.");
    int rating = body.get("rating") instanceof Number n ? n.intValue() : 0;
    String title = body.get("title") instanceof String s ? s.trim() : ""; String text = body.get("body") instanceof String s ? s.trim() : "";
    if (rating < 1 || rating > 5) return error(400,"validation_failed","Choose a rating from 1 to 5.");
    if (title.length()>120 || text.length()>1000) return error(400,"validation_failed","Review title must be at most 120 characters and review text at most 1,000 characters.");
    if (title.isBlank() && text.isBlank()) return error(400,"validation_failed","Add a title or some review text.");
    try { UUID id = jdbc.queryForObject("INSERT INTO sketchizi_ai.reviews(account_subject,display_name,rating,title,body) VALUES (?,?,?,?,?) RETURNING id", UUID.class, subject(user), displayName(user), rating, title.isBlank()?null:title, text.isBlank()?null:text); return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(Map.of("id",id,"status","PENDING","message","Your review was submitted for moderation.")); }
    catch (DuplicateKeyException ex) { return error(409,"review_exists","You already have an active review. Manage it from My Reviews."); }
  }
  @GetMapping("/api/reviews/mine")
  public ResponseEntity<?> myReview(@AuthenticationPrincipal OidcUser user) {
    if(user==null) return error(401,"authentication_required","Sign in to view your review.");
    List<Map<String,Object>> rows=jdbc.queryForList("SELECT id,rating,title,body,status,rejection_reason AS \"rejectionReason\",created_at AS \"createdAt\",updated_at AS \"updatedAt\",published_at AS \"publishedAt\" FROM sketchizi_ai.reviews WHERE account_subject=? AND status<>'DELETED' LIMIT 1",subject(user));
    return ok(Map.of("review",rows.isEmpty()?Map.of():rows.get(0)));
  }
  @PatchMapping("/api/reviews/mine")
  public ResponseEntity<?> updateReview(@AuthenticationPrincipal OidcUser user,@RequestBody Map<String,Object> body) {
    if(user==null) return error(401,"authentication_required","Sign in to edit your review.");
    int rating=body.get("rating") instanceof Number n?n.intValue():0; String title=body.get("title") instanceof String s?s.trim():""; String text=body.get("body") instanceof String s?s.trim():"";
    if(rating<1||rating>5||title.length()>120||text.length()>1000||(title.isBlank()&&text.isBlank())) return error(400,"validation_failed","Provide a rating from 1 to 5 and a title or review text within the limits.");
    int changed=jdbc.update("UPDATE sketchizi_ai.reviews SET rating=?,title=?,body=?,status=CASE WHEN status='PUBLISHED' THEN 'PUBLISHED' ELSE 'PENDING' END,rejection_reason=NULL,updated_at=CURRENT_TIMESTAMP,published_at=CASE WHEN status='PUBLISHED' THEN CURRENT_TIMESTAMP ELSE NULL END WHERE account_subject=? AND status<>'DELETED'",rating,title.isBlank()?null:title,text.isBlank()?null:text,subject(user));
    return changed==0?error(404,"review_not_found","You do not have an active review to edit."):ok(Map.of("status","updated"));
  }
  @DeleteMapping("/api/reviews/mine")
  public ResponseEntity<?> deleteReview(@AuthenticationPrincipal OidcUser user) { if(user==null)return error(401,"authentication_required","Sign in to delete your review."); int n=jdbc.update("UPDATE sketchizi_ai.reviews SET status='DELETED',display_name='Deleted user',title=NULL,body=NULL,deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE account_subject=? AND status<>'DELETED'",subject(user)); return n==0?error(404,"review_not_found","No active review was found."):ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build(); }
  @PostMapping("/api/reviews/{id}/reports")
  public ResponseEntity<?> reportReview(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id,@RequestBody Map<String,Object> body) {
    if(user==null)return error(401,"authentication_required","Sign in to report a review."); String reason=body.get("reason") instanceof String s?s.trim():""; if(reason.isBlank()||reason.length()>500)return error(400,"validation_failed","Provide a report reason up to 500 characters.");
    try { int inserted=jdbc.update("INSERT INTO sketchizi_ai.review_reports(review_id,reporter_subject,reason) SELECT id,?,? FROM sketchizi_ai.reviews WHERE id=? AND status='PUBLISHED'",subject(user),reason,id); if(inserted==0)return error(404,"review_not_found","Published review was not found."); return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(Map.of("status","received")); } catch(DuplicateKeyException e){return error(409,"already_reported","You have already reported this review.");}
  }
  @GetMapping("/api/feedback/mine")
  public ResponseEntity<?> myFeedback(@AuthenticationPrincipal OidcUser user) { if(user==null)return error(401,"authentication_required","Sign in to view your feedback."); return ok(Map.of("items",jdbc.queryForList("SELECT id,category,summary,status,created_at AS \"createdAt\",updated_at AS \"updatedAt\" FROM sketchizi_ai.feedback_submissions WHERE account_subject=? ORDER BY created_at DESC LIMIT 100",subject(user)))); }
  @PostMapping("/api/feedback")
  public ResponseEntity<?> createFeedback(@AuthenticationPrincipal OidcUser user,@RequestBody Map<String,Object> body) {
    if(user==null)return error(401,"authentication_required","Sign in to submit private feedback."); String category=body.get("category") instanceof String s?s:""; String description=body.get("description") instanceof String s?s.trim():""; String reference=body.get("reference") instanceof String s?s.trim():""; String summary=body.get("summary") instanceof String s?s.trim():"";
    if(!Set.of("BUG_REPORT","FEATURE_REQUEST","USABILITY_IMPROVEMENT","OTHER").contains(category)||description.length()<10||description.length()>5000||reference.length()>300)return error(400,"validation_failed","Choose a category and provide a description between 10 and 5,000 characters."); if(summary.isBlank())summary=description.length()>157?description.substring(0,157)+"...":description; if(summary.length()>160)summary=summary.substring(0,160);
    UUID id=jdbc.queryForObject("INSERT INTO sketchizi_ai.feedback_submissions(account_subject,category,summary,description,reference) VALUES (?,?,?,?,?) RETURNING id",UUID.class,subject(user),category,summary,description,reference.isBlank()?null:reference);
    jdbc.update("INSERT INTO sketchizi_ai.feedback_status_history(feedback_id,new_status,actor_subject) VALUES (?,'RECEIVED',?)",id,subject(user)); return ResponseEntity.status(201).cacheControl(CacheControl.noStore()).body(Map.of("id",id,"status","RECEIVED"));
  }
  @GetMapping("/api/feedback/{id}")
  public ResponseEntity<?> feedbackDetail(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id) {
    if(user==null)return error(401,"authentication_required","Sign in to view feedback."); boolean isAdmin=admin(user); List<Map<String,Object>> rows=isAdmin?jdbc.queryForList("SELECT f.id,f.category,f.summary,f.description,f.reference,f.status,f.created_at AS \"createdAt\",f.updated_at AS \"updatedAt\" FROM sketchizi_ai.feedback_submissions f WHERE f.id=?",id):jdbc.queryForList("SELECT f.id,f.category,f.summary,f.description,f.reference,f.status,f.created_at AS \"createdAt\",f.updated_at AS \"updatedAt\" FROM sketchizi_ai.feedback_submissions f WHERE f.id=? AND f.account_subject=?",id,subject(user)); if(rows.isEmpty())return error(404,"feedback_not_found","Feedback was not found.");
    List<Map<String,Object>> history=jdbc.queryForList("SELECT old_status AS \"oldStatus\",new_status AS \"newStatus\",message,created_at AS \"createdAt\" FROM sketchizi_ai.feedback_status_history WHERE feedback_id=? ORDER BY created_at",id);
    List<Map<String,Object>> responses=isAdmin?jdbc.queryForList("SELECT response,created_at AS \"createdAt\" FROM sketchizi_ai.feedback_admin_responses WHERE feedback_id=? ORDER BY created_at DESC",id):jdbc.queryForList("SELECT response,created_at AS \"createdAt\" FROM sketchizi_ai.feedback_admin_responses WHERE feedback_id=? ORDER BY created_at DESC LIMIT 1",id);
    return ok(Map.of("feedback",rows.get(0),"history",history,"adminResponses",responses));
  }
  @GetMapping("/api/admin/reviews")
  public ResponseEntity<?> adminReviews(@AuthenticationPrincipal OidcUser user,@RequestParam(defaultValue="PENDING") String status) { if(!admin(user))return error(user==null?401:403,"admin_required","Administrator access is required."); if(!Set.of("PENDING","PUBLISHED","REJECTED").contains(status))return error(400,"invalid_status","Invalid review status."); return ok(Map.of("items",jdbc.queryForList("SELECT id,account_subject AS \"accountSubject\",display_name AS \"displayName\",rating,title,body,status,created_at AS \"createdAt\" FROM sketchizi_ai.reviews WHERE status=? ORDER BY created_at ASC LIMIT 200",status))); }
  @PostMapping("/api/admin/reviews/{id}/approve")
  public ResponseEntity<?> approveReview(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id) { if(!admin(user))return error(user==null?401:403,"admin_required","Administrator access is required."); int n=jdbc.update("UPDATE sketchizi_ai.reviews SET status='PUBLISHED',published_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,rejection_reason=NULL WHERE id=? AND status='PENDING'",id); return n==0?error(409,"stale_review","Review was not pending; refresh the queue."):ok(Map.of("status","PUBLISHED")); }
  @PostMapping("/api/admin/reviews/{id}/reject")
  public ResponseEntity<?> rejectReview(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id,@RequestBody Map<String,Object> body) { if(!admin(user))return error(user==null?401:403,"admin_required","Administrator access is required."); String reason=body.get("reason") instanceof String s?s.trim():""; if(reason.isBlank()||reason.length()>1000)return error(400,"validation_failed","A rejection reason up to 1,000 characters is required."); int n=jdbc.update("UPDATE sketchizi_ai.reviews SET status='REJECTED',rejection_reason=?,published_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PENDING'",reason,id); return n==0?error(409,"stale_review","Review was not pending; refresh the queue."):ok(Map.of("status","REJECTED")); }
  @GetMapping("/api/admin/reports")
  public ResponseEntity<?> adminReports(@AuthenticationPrincipal OidcUser user) { if(!admin(user))return error(user==null?401:403,"admin_required","Administrator access is required."); return ok(Map.of("items",jdbc.queryForList("SELECT r.id,r.review_id AS \"reviewId\",r.reporter_subject AS \"reporterSubject\",r.reason,r.status,r.created_at AS \"createdAt\",v.display_name AS \"displayName\",v.rating,v.title,v.body FROM sketchizi_ai.review_reports r JOIN sketchizi_ai.reviews v ON v.id=r.review_id WHERE r.status='OPEN' ORDER BY r.created_at ASC LIMIT 200"))); }
  @PostMapping("/api/admin/reports/{id}/dismiss")
  public ResponseEntity<?> dismissReport(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id) { if(!admin(user))return error(user==null?401:403,"admin_required","Administrator access is required."); int n=jdbc.update("UPDATE sketchizi_ai.review_reports SET status='DISMISSED',resolved_at=CURRENT_TIMESTAMP WHERE id=? AND status='OPEN'",id); return n==0?error(409,"stale_report","Report is no longer open."):ok(Map.of("status","DISMISSED")); }
  @PostMapping("/api/admin/reports/{id}/action") @Transactional
  public ResponseEntity<?> actionReport(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id) { if(!admin(user))return error(user==null?401:403,"admin_required","Administrator access is required."); List<Map<String,Object>> rows=jdbc.queryForList("SELECT review_id FROM sketchizi_ai.review_reports WHERE id=? AND status='OPEN' FOR UPDATE",id); if(rows.isEmpty())return error(409,"stale_report","Report is no longer open."); UUID reviewId=(UUID)rows.get(0).get("review_id"); jdbc.update("UPDATE sketchizi_ai.reviews SET status='DELETED',display_name='Deleted user',title=NULL,body=NULL,deleted_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='PUBLISHED'",reviewId); jdbc.update("UPDATE sketchizi_ai.review_reports SET status='ACTIONED',resolved_at=CURRENT_TIMESTAMP WHERE id=? AND status='OPEN'",id); return ok(Map.of("status","ACTIONED")); }
  @GetMapping("/api/admin/feedback")
  public ResponseEntity<?> adminFeedback(@AuthenticationPrincipal OidcUser user,@RequestParam(required=false) String status) { if(!admin(user))return error(user==null?401:403,"admin_required","Administrator access is required."); if(status==null||status.isBlank())return ok(Map.of("items",jdbc.queryForList("SELECT id,account_subject AS \"accountSubject\",category,summary,status,created_at AS \"createdAt\" FROM sketchizi_ai.feedback_submissions ORDER BY created_at DESC LIMIT 200"))); if(!Set.of("RECEIVED","UNDER_REVIEW","PLANNED","RESOLVED","DECLINED").contains(status))return error(400,"invalid_status","Invalid feedback status."); return ok(Map.of("items",jdbc.queryForList("SELECT id,account_subject AS \"accountSubject\",category,summary,status,created_at AS \"createdAt\" FROM sketchizi_ai.feedback_submissions WHERE status=? ORDER BY created_at DESC LIMIT 200",status))); }
  @PatchMapping("/api/admin/feedback/{id}") @Transactional
  public ResponseEntity<?> updateFeedback(@AuthenticationPrincipal OidcUser user,@PathVariable UUID id,@RequestBody Map<String,Object> body) { if(!admin(user))return error(user==null?401:403,"admin_required","Administrator access is required."); String status=body.get("status") instanceof String s?s:""; String response=body.get("response") instanceof String s?s.trim():""; if(!status.isBlank()&&!Set.of("RECEIVED","UNDER_REVIEW","PLANNED","RESOLVED","DECLINED").contains(status))return error(400,"invalid_status","Invalid feedback status."); if(response.length()>4000)return error(400,"validation_failed","Response must be at most 4,000 characters."); List<Map<String,Object>> current=jdbc.queryForList("SELECT status FROM sketchizi_ai.feedback_submissions WHERE id=? FOR UPDATE",id); if(current.isEmpty())return error(404,"feedback_not_found","Feedback was not found."); String old=(String)current.get(0).get("status"); if(!status.isBlank()&&!status.equals(old)){jdbc.update("UPDATE sketchizi_ai.feedback_submissions SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",status,id); jdbc.update("INSERT INTO sketchizi_ai.feedback_status_history(feedback_id,old_status,new_status,actor_subject) VALUES (?,?,?,?)",id,old,status,subject(user));} if(!response.isBlank())jdbc.update("INSERT INTO sketchizi_ai.feedback_admin_responses(feedback_id,admin_subject,response) VALUES (?,?,?)",id,subject(user),response); return ok(Map.of("status",status.isBlank()?old:status)); }
}

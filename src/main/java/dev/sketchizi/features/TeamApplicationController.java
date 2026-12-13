package dev.sketchizi.features;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;

@RestController
public class TeamApplicationController {
  private final JavaMailSender mailSender;
  private final String recipient;
  private final String sender;
  private final String smtpHost;
  private final String smtpUsername;
  private final String smtpPassword;
  private final long maxBytes;
  public TeamApplicationController(JavaMailSender mailSender,
      @Value("${app.team-applications.recipient:}") String recipient,
      @Value("${app.team-applications.sender:}") String sender,
      @Value("${spring.mail.host:}") String smtpHost,
      @Value("${spring.mail.username:}") String smtpUsername,
      @Value("${spring.mail.password:}") String smtpPassword,
      @Value("${app.team-applications.max-cv-bytes:5242880}") long maxBytes) {
    this.mailSender=mailSender; this.recipient=recipient; this.sender=sender;
    this.smtpHost=smtpHost; this.smtpUsername=smtpUsername; this.smtpPassword=smtpPassword;
    this.maxBytes=Math.max(1,Math.min(maxBytes,10_485_760));
  }
  private ResponseEntity<?> error(int status,String code,String message){return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).body(Map.of("code",code,"error",message));}
  @PostMapping(value="/api/team-applications",consumes="multipart/form-data")
  public ResponseEntity<?> submit(@RequestParam String name,@RequestParam String email,@RequestParam String interest,@RequestParam String message,@RequestParam("cv") MultipartFile cv) {
    String safeName=name==null?"":name.trim(), safeEmail=email==null?"":email.trim(), safeInterest=interest==null?"":interest.trim(), safeMessage=message==null?"":message.trim();
    if(safeName.isBlank()||safeName.length()>120||safeEmail.length()>320||!safeEmail.matches("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")||safeMessage.length()<10||safeMessage.length()>3000||!java.util.Set.of("FRONTEND","BACKEND","UI_UX","DEVOPS","OTHER").contains(safeInterest)) return error(400,"validation_failed","Check the name, email, area of interest and introduction fields.");
    if(cv==null||cv.isEmpty())return error(400,"cv_required","Attach your CV to continue."); if(cv.getSize()>maxBytes)return error(413,"cv_too_large","The CV exceeds the upload size limit.");
    String filename=StringUtils.cleanPath(cv.getOriginalFilename()==null?"cv":cv.getOriginalFilename()); String lower=filename.toLowerCase(java.util.Locale.ROOT); String contentType=cv.getContentType()==null?"":cv.getContentType().toLowerCase(java.util.Locale.ROOT);
    boolean pdf=lower.endsWith(".pdf")&&contentType.equals("application/pdf"); boolean docx=lower.endsWith(".docx")&&(contentType.equals("application/vnd.openxmlformats-officedocument.wordprocessingml.document")||contentType.equals("application/octet-stream"));
    if(!pdf&&!docx)return error(415,"unsupported_cv_type","Upload a PDF or DOCX CV.");
    try { byte[] bytes=cv.getBytes(); if(pdf&&!(bytes.length>=5&&new String(bytes,0,5,StandardCharsets.US_ASCII).equals("%PDF-")))return error(415,"invalid_cv","The uploaded PDF could not be verified."); if(docx&&!(bytes.length>=2&&bytes[0]=='P'&&bytes[1]=='K'))return error(415,"invalid_cv","The uploaded DOCX could not be verified.");
      if(recipient.isBlank()||sender.isBlank()||smtpHost.isBlank()||smtpUsername.isBlank()||smtpPassword.isBlank())return error(503,"email_not_configured","Team applications are temporarily unavailable until email delivery is configured.");
      MimeMessage mime=mailSender.createMimeMessage(); MimeMessageHelper helper=new MimeMessageHelper(mime,true,StandardCharsets.UTF_8.name()); helper.setTo(recipient); helper.setFrom(sender); helper.setReplyTo(safeEmail); helper.setSubject("Sketchizi team application — "+safeInterest); helper.setText("New Sketchizi team application\n\nName: "+safeName+"\nEmail: "+safeEmail+"\nArea of interest: "+safeInterest+"\n\nIntroduction:\n"+safeMessage+"\n",false); helper.addAttachment(filename, new org.springframework.core.io.ByteArrayResource(bytes),pdf?"application/pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document"); mailSender.send(mime);
      return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(Map.of("status","accepted","message","Application accepted for email delivery."));
    } catch(IOException|MessagingException|MailException ex) { return error(502,"email_delivery_failed","The application could not be delivered. Please try again later."); }
  }
}

package dev.sketchizi.workspace;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** Runs the image backfill once at startup when app.workspace.files.backfill-enabled=true (default off). */
@Component
@ConditionalOnProperty(prefix = "app.workspace.files", name = "backfill-enabled", havingValue = "true")
public class WorkspaceFileBackfillRunner implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(WorkspaceFileBackfillRunner.class);
    private final WorkspaceFileBackfillService backfill;

    public WorkspaceFileBackfillRunner(WorkspaceFileBackfillService backfill) {
        this.backfill = backfill;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            backfill.backfillAll();
        } catch (RuntimeException e) {
            log.error("Workspace file backfill aborted ({})", e.getClass().getSimpleName());
        }
    }
}

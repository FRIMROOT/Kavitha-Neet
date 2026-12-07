# Database migration

The syllabus migration targets only `chapters` and `syllabusVersions`. The seed marks the previous version inactive and merges the 42 chapter records and new version metadata in one batch. It preserves chapter IDs referenced by mastery, quiz attempts, mistakes and exams. New questions may include `topicId`, `estimatedTrainingLevel`, `authoredBy` and `templateFamily`. Legacy question records remain readable without those fields.

```powershell
npm.cmd run syllabus:seed
npm.cmd run syllabus:seed -- --inspect --project=<configured Firebase project>
npm.cmd run syllabus:seed -- --apply --project=<configured Firebase project>
```

The first command prints the target and counts without connecting to Firestore. The second reads the target project and reports the affected chapter IDs and active versions without writes. The third applies the seed after an explicit project match. The read-only inspection on 7 December 2026 found 34 existing chapter IDs that the migration will preserve, eight chapter IDs to add, and `NEET_UG_2026_v1` active. Compare counts and record the existing scheduler configuration before rollout. The same syllabus writer is used during new account provisioning.

The numerical bank seeds only missing IDs through an atomic transaction and skips existing records, including quarantined versions. Calibrated questions become available as maintenance or practice validates them. Readiness for the harder blueprint depends on real subject and level counts.

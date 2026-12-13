<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit(1);

$root = dirname(__DIR__, 2);
$files = [];
foreach (['api', 'database', 'scripts'] as $directory) {
    $source = new RecursiveDirectoryIterator("$root/$directory", FilesystemIterator::SKIP_DOTS);
    $source = new RecursiveCallbackFilterIterator($source, static fn(SplFileInfo $entry): bool =>
        !$entry->isLink() && (!$entry->isDir() || !in_array($entry->getFilename(), ['uploads', 'storage', 'backups', 'vendor'], true)));
    foreach (new RecursiveIteratorIterator($source) as $file) {
        if ($file->getExtension() === 'php') $files[] = $file->getPathname();
    }
}
sort($files);

$failures = 0;
foreach ($files as $path) {
    $process = proc_open([PHP_BINARY, '-l', $path], [
        0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['redirect', 1],
    ], $pipes);
    if (!is_resource($process)) {
        fwrite(STDERR, "Could not start PHP lint.\n");
        exit(1);
    }
    fclose($pipes[0]);
    $output = stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    if (proc_close($process) !== 0) {
        fwrite(STDERR, $output);
        ++$failures;
    }
}
printf("PHP lint: %d files checked, %d failures.\n", count($files), $failures);
exit($failures === 0 ? 0 : 1);

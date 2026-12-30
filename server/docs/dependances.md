# Dépendances directes et licences

| Paquet | Version | Licence | Usage |
|---|---|---|---|
| @fastify/cors | 11.4.3 | MIT | exécution |
| @fastify/multipart | 10.1.10 | MIT | exécution |
| @fastify/rate-limit | 11.3.1 | MIT | exécution |
| @fastify/swagger | 9.10.0 | MIT | exécution |
| @fastify/swagger-ui | 6.1.5 | MIT | exécution |
| csv-parse | 7.0.3 | MIT | exécution |
| exceljs | 4.4.0 | MIT | exécution |
| fastify | 5.12.10 | MIT | exécution |
| fastify-type-provider-zod | 7.0.0 | MIT | exécution |
| nodemailer | 11.4.1 | MIT-0 | exécution |
| openapi-types | 12.1.3 | MIT | exécution |
| otpauth | 9.6.0 | MIT | exécution |
| pg | 8.23.1 | MIT | exécution |
| sharp | 0.35.6 | Apache-2.0 | exécution |
| zod | 4.6.7 | MIT | exécution |
| @types/node | 22.20.8 | MIT | développement |
| @types/nodemailer | 8.0.2 | MIT | développement |
| @types/pg | 8.23.1 | MIT | développement |
| tsx | 4.23.16 | MIT | développement |
| typescript | 7.0.2 | Apache-2.0 | développement |

`sharp` embarque la bibliothèque libvips (LGPL-3.0). Versions imposées (`overrides`) : `unzipper` et `uuid`, pour corriger des failles connues. Liste complète : `package-lock.json`.

Ajouts : `aws4fetch` (MIT), signature des requêtes S3. L'image Docker installe ffmpeg (LGPL/GPL, avec x264 sous GPL) :
vérifier les obligations de licence si l'image est distribuée à un tiers.

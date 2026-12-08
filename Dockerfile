# ==========================================
# Multi-stage Dockerfile for SignEase E-Sign
# ==========================================

# Stage 1: Build Frontend SPA
FROM node:20-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# Stage 2: Build Spring Boot JAR with embedded static frontend
FROM maven:3.9.6-eclipse-temurin-21-alpine AS backend-builder
WORKDIR /app/backend
COPY backend/pom.xml .
COPY backend/settings.xml .
COPY backend/src ./src

# Copy built frontend assets to Spring Boot static resources and templates
COPY --from=frontend-builder /app/frontend/dist ./src/main/resources/static/
COPY --from=frontend-builder /app/frontend/dist/index.html ./src/main/resources/templates/index.html

RUN mvn clean package -s settings.xml -DskipTests -B

# Stage 3: Lightweight Production Runtime
FROM eclipse-temurin:21-jre-alpine
WORKDIR /app

# Install fontconfig and fonts for PDF rendering (Apache PDFBox requires fonts)
RUN apk add --no-cache fontconfig ttf-dejavu

# Create upload directories
RUN mkdir -p /app/uploads/documents /app/uploads/sealed /app/uploads/signatures

# Copy built JAR from backend builder
COPY --from=backend-builder /app/backend/target/*.jar app.jar

ENV PORT=8080
ENV SPRING_PROFILES_ACTIVE=prod
EXPOSE 8080

ENTRYPOINT ["java", "-XX:+UseSerialGC", "-XX:MaxRAMPercentage=65.0", "-Xss512k", "-XX:TieredStopAtLevel=1", "-Djava.security.egd=file:/dev/./urandom", "-Dserver.address=0.0.0.0", "-jar", "app.jar"]


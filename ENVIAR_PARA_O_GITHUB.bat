@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Enviando a exposicao para https://github.com/Mateux14/Olhares-de-dentro ...
git config user.name >nul 2>&1 || git config --global user.name "Mateus dos Santos Lustosa"
git config user.email >nul 2>&1 || git config --global user.email "Mateux14@users.noreply.github.com"
if not exist .git git init -b main
git add -A
git commit -m "Exposicao virtual 3D Olhares de dentro" >nul 2>&1
git branch -M main
git remote remove origin >nul 2>&1
git remote add origin https://github.com/Mateux14/Olhares-de-dentro.git
git push -u origin main --force
echo.
echo Pronto! Se apareceu algum erro acima, tire um print e mande para o Claude.
pause

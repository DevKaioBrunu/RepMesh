-- Somente catálogo global: sem credenciais ou dados pessoais.
insert into public.exercises(id,name,muscle,equipment,instructions) values
('10000000-0000-4000-a000-000000000001','Supino reto com barra','Peito','Barra','Apoie os pés no chão. Mantenha as escápulas estáveis e desça a barra com controle.'),
('10000000-0000-4000-a000-000000000002','Supino inclinado com halteres','Peito','Halteres','Mantenha os punhos alinhados. Desça os halteres sem perder o controle do movimento.'),
('10000000-0000-4000-a000-000000000003','Crucifixo na máquina','Peito','Máquina','Ajuste o banco à altura dos ombros e mantenha os cotovelos levemente flexionados.'),
('10000000-0000-4000-a000-000000000004','Tríceps na polia','Tríceps','Polia','Mantenha os cotovelos junto ao tronco. Estenda os braços sem inclinar o corpo.'),
('10000000-0000-4000-a000-000000000005','Agachamento livre','Pernas','Barra','Mantenha os pés firmes e o tronco estável. Respeite sua amplitude de movimento.'),
('10000000-0000-4000-a000-000000000006','Leg press 45°','Pernas','Máquina','Apoie a lombar no encosto e evite estender completamente os joelhos.'),
('10000000-0000-4000-a000-000000000007','Cadeira extensora','Pernas','Máquina','Ajuste o eixo da máquina ao joelho. Execute sem impulsionar a carga.'),
('10000000-0000-4000-a000-000000000008','Mesa flexora','Pernas','Máquina','Mantenha o quadril apoiado e faça a flexão com controle.'),
('10000000-0000-4000-a000-000000000009','Puxada frontal','Costas','Polia','Puxe em direção à parte superior do peito sem balançar o tronco.'),
('10000000-0000-4000-a000-000000000010','Remada baixa','Costas','Polia','Mantenha a coluna neutra e aproxime as escápulas ao puxar.'),
('10000000-0000-4000-a000-000000000011','Rosca alternada','Bíceps','Halteres','Mantenha os cotovelos estáveis e evite impulsionar o tronco.'),
('10000000-0000-4000-a000-000000000012','Desenvolvimento com halteres','Ombros','Halteres','Eleve os halteres com o abdômen firme e os punhos alinhados.'),
('10000000-0000-4000-a000-000000000013','Elevação lateral','Ombros','Halteres','Eleve os braços com controle, sem encolher os ombros.'),
('10000000-0000-4000-a000-000000000014','Prancha abdominal','Abdômen','Peso corporal','Mantenha quadril e ombros alinhados. Respire durante toda a sustentação.'),
('10000000-0000-4000-a000-000000000015','Flexão de braços','Peito','Peso corporal','Mantenha o corpo alinhado e flexione os cotovelos sem deixar o quadril cair.')
on conflict(id) do nothing;

-- Instala o catálogo textual autorizado após criar os UUIDs globais estáveis.
select private.install_text_catalog_20261211();
